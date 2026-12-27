import Link from "next/link";
import { PackageSearch, SearchX } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { signImageUrls } from "@/lib/listings/storage";
import ListingCard from "@/components/listings/ListingCard";
import type { ListingCardData } from "@/components/listings/ListingCard";
import ListingsMapViewLoader from "@/components/listings/ListingsMapViewLoader";
import type { ListingMapPin } from "@/components/listings/ListingsMapView";
import LocationAutocompleteField from "@/components/listings/LocationAutocompleteField";
import EmptyState from "@/components/ui/EmptyState";
import {
  LISTING_CATEGORIES,
  PRICE_UNITS,
  type ListingCategory,
  type PriceUnit,
} from "@/lib/listings/categories";

// No pagination UI required for MVP (spec §5.4) — a hard cap on the most
// recent rows is an acceptable simplification.
const INDEX_LIMIT = 60;

type SearchParams = {
  category?: string;
  location?: string;
  price_min?: string;
  price_max?: string;
  price_unit?: string;
  view?: string;
};

// Preserves every currently-active filter when switching views — the
// toggle is a plain link, not a form, so it must carry the current filter
// state itself rather than relying on a submit. Uses the raw `params`
// strings (not the already-narrowed/validated `category`/`trimmedLocation`
// etc.) because this is pure passthrough of whatever is already in the
// URL, not a second validation pass — if an invalid value were somehow in
// the URL already, round-tripping it unchanged is harmless and matches how
// every other link-with-querystring on this page already behaves.
function buildViewHref(targetView: "list" | "map", params: SearchParams): string {
  const qs = new URLSearchParams();
  if (params.category) qs.set("category", params.category);
  if (params.location) qs.set("location", params.location);
  if (params.price_min) qs.set("price_min", params.price_min);
  if (params.price_max) qs.set("price_max", params.price_max);
  if (params.price_unit) qs.set("price_unit", params.price_unit);
  if (targetView === "map") qs.set("view", "map");
  // view=list is the default and intentionally omitted, so a plain
  // "/listings" (no view param) always means list — keeps default/shared
  // URLs clean, matches how an absent category/location param already
  // means "no filter" rather than an explicit empty string.
  const qsString = qs.toString();
  return qsString ? `/listings?${qsString}` : "/listings";
}

function isValidCategory(value: string | undefined): value is ListingCategory {
  return LISTING_CATEGORIES.some((c) => c.value === value);
}

function isValidPriceUnit(value: string | undefined): value is PriceUnit {
  return PRICE_UNITS.some((u) => u.value === value);
}

/** Absent, empty, non-numeric, or negative input parses to `undefined` (M4 spec §3/§4). */
function parseValidPrice(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

const inputClassName =
  "w-full rounded-2xl border border-line bg-surface/60 backdrop-blur-sm px-4 py-2.5 text-sm text-foreground placeholder:text-zinc-400 outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 dark:placeholder:text-zinc-500";

export default async function ListingsIndexPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;

  const view: "list" | "map" = params.view === "map" ? "map" : "list";

  const category = isValidCategory(params.category) ? params.category : undefined;
  const trimmedLocation = params.location?.trim();
  let min = parseValidPrice(params.price_min);
  let max = parseValidPrice(params.price_max);
  if (min !== undefined && max !== undefined && min > max) {
    [min, max] = [max, min];
  }
  const priceUnit =
    min !== undefined || max !== undefined
      ? isValidPriceUnit(params.price_unit)
        ? params.price_unit
        : "day"
      : undefined;

  // "Active filter" per M4 spec §8/§9 — a lone `price_unit` with no
  // price_min/price_max does not count, since it has no effect on the query.
  const hasActiveFilter =
    category !== undefined || Boolean(trimmedLocation) || min !== undefined || max !== undefined;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // `status = 'published'` is always true per §1's "no draft workflow"
  // decision, but the filter is written explicitly so it's a no-op-safe
  // query rather than a behavior engineers need to remember to add later.
  let query = supabase
    .from("listings")
    .select("id, title, category, price_amount, price_unit, location, lat, lng, owner_id")
    .eq("status", "published");

  if (category) {
    query = query.eq("category", category);
  }

  if (trimmedLocation) {
    query = query.ilike("location", `%${trimmedLocation}%`);
  }

  if (priceUnit) {
    query = query.eq("price_unit", priceUnit);
    if (min !== undefined) query = query.gte("price_amount", min);
    if (max !== undefined) query = query.lte("price_amount", max);
  }

  const { data: listings } = await query
    .order("created_at", { ascending: false })
    .limit(INDEX_LIMIT);

  const listingIds = (listings ?? []).map((l) => l.id);
  const { data: covers } =
    listingIds.length > 0
      ? await supabase
          .from("listing_images")
          .select("listing_id, storage_path")
          .in("listing_id", listingIds)
          .eq("position", 0)
      : { data: [] as { listing_id: string; storage_path: string }[] };

  const urlByPath = await signImageUrls(
    supabase,
    (covers ?? []).map((c) => c.storage_path),
  );
  const coverByListingId = new Map(
    (covers ?? []).map((c) => [c.listing_id, urlByPath.get(c.storage_path) ?? null]),
  );

  // Favorites feature: one query for "which of these listings has the
  // current viewer already saved" — only run when logged in (a logged-out
  // viewer can't have any rows in `favorites`, RLS would just return none
  // anyway, so skip the round trip entirely).
  const { data: favoriteRows } =
    user && listingIds.length > 0
      ? await supabase
          .from("favorites")
          .select("listing_id")
          .eq("user_id", user.id)
          .in("listing_id", listingIds)
      : { data: [] as { listing_id: string }[] };
  const favoritedListingIds = new Set((favoriteRows ?? []).map((f) => f.listing_id));
  // Kept out of `ListingCardData`/`cards` itself (that type has no owner_id
  // field, see ListingCard.tsx's comment) — only used below to decide
  // whether to render the heart at all for the viewer's own listing.
  const ownerIdByListingId = new Map((listings ?? []).map((l) => [l.id, l.owner_id]));

  const cards: ListingCardData[] = (listings ?? []).map((l) => ({
    id: l.id,
    title: l.title,
    category: l.category,
    price_amount: l.price_amount,
    price_unit: l.price_unit,
    location: l.location,
    coverUrl: coverByListingId.get(l.id) ?? null,
    isFavorited: favoritedListingIds.has(l.id),
  }));

  // Derived from the raw `listings` rows (not from `cards`/`ListingCardData`,
  // so `ListingCardData`'s shape — and `ListingCard.tsx`'s prop contract —
  // stays untouched by this feature). Listings with null lat/lng are simply
  // omitted, never an error, never a placeholder marker for them.
  const mapPins: ListingMapPin[] = (listings ?? [])
    .filter(
      (l): l is typeof l & { lat: number; lng: number } =>
        l.lat != null && l.lng != null,
    )
    .map((l) => ({
      id: l.id,
      title: l.title,
      price_amount: l.price_amount,
      price_unit: l.price_unit,
      lat: l.lat,
      lng: l.lng,
    }));

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-12">
      {/* Concept B "Signal" §B.7: a shallow gradient-mesh band behind the
          <h1> + filter bar — an evolution of layout.tsx's existing ambient
          corner glows, made into a deliberate compositional element on this
          page rather than ambient background noise (spec §B.2). */}
      <div className="relative mb-6 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-primary/15 via-surface-muted to-accent/10 px-4 py-6 sm:px-6 sm:py-8">
        <div
          className="pointer-events-none absolute -top-16 -left-10 h-56 w-56 rounded-full bg-primary/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-16 -right-10 h-56 w-56 rounded-full bg-accent/20 blur-3xl"
          aria-hidden="true"
        />

        <h1 className="relative font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Browse listings
        </h1>

        <form
          method="GET"
          action="/listings"
          className="relative mt-6 flex flex-col gap-3 rounded-[1.75rem] bg-surface/70 p-5 backdrop-blur-md shadow-sm sm:flex-row sm:flex-wrap sm:items-end sm:gap-3"
        >
        <label className="flex w-full flex-col gap-1 text-sm sm:w-40">
          <span className="font-medium text-foreground">Category</span>
          <select
            name="category"
            defaultValue={category ?? ""}
            className={inputClassName}
          >
            <option value="">All categories</option>
            {LISTING_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        <div className="w-full text-sm sm:w-40">
          <LocationAutocompleteField
            id="location-filter"
            name="location"
            label="Location"
            defaultValue={params.location ?? ""}
            placeholder="e.g. Etobicoke"
            inputClassName={inputClassName}
          />
        </div>

        <div className="flex w-full items-end gap-2 sm:w-auto">
          <label className="flex w-full flex-col gap-1 text-sm sm:w-24">
            <span className="font-medium text-foreground">Min price</span>
            <input
              type="number"
              name="price_min"
              min="0"
              step="0.01"
              defaultValue={params.price_min ?? ""}
              placeholder="Min $"
              className={inputClassName}
            />
          </label>

          <label className="flex w-full flex-col gap-1 text-sm sm:w-24">
            <span className="font-medium text-foreground">Max price</span>
            <input
              type="number"
              name="price_max"
              min="0"
              step="0.01"
              defaultValue={params.price_max ?? ""}
              placeholder="Max $"
              className={inputClassName}
            />
          </label>

          <label className="flex w-full flex-col gap-1 text-sm sm:w-24">
            <span className="font-medium text-foreground">Per</span>
            <select
              name="price_unit"
              defaultValue={isValidPriceUnit(params.price_unit) ? params.price_unit : "day"}
              className={inputClassName}
            >
              {PRICE_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          type="submit"
          className="flex h-10 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-all duration-200 hover:brightness-110 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:w-auto"
        >
          Apply filters
        </button>

        {hasActiveFilter && (
          <Link
            href="/listings"
            className="w-full text-center text-sm font-medium text-accent underline-offset-2 hover:underline hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm sm:w-auto sm:text-left"
          >
            Clear filters
          </Link>
        )}
        </form>
      </div>

      {/* Toggle renders unconditionally — a view preference, independent of
          whether the current filters return any results. */}
      <div
        role="group"
        aria-label="Results view"
        className="mb-4 inline-flex items-center gap-1 rounded-full border border-line bg-surface-muted p-1"
      >
        <Link
          href={buildViewHref("list", params)}
          aria-current={view === "list" ? "true" : undefined}
          className={`flex h-11 min-w-[88px] items-center justify-center rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
            view === "list"
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-surface"
          }`}
        >
          List
        </Link>
        <Link
          href={buildViewHref("map", params)}
          aria-current={view === "map" ? "true" : undefined}
          className={`flex h-11 min-w-[88px] items-center justify-center rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
            view === "map"
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-surface"
          }`}
        >
          Map
        </Link>
      </div>

      {cards.length === 0 ? (
        hasActiveFilter ? (
          <EmptyState icon={SearchX} title="No tools match your filters." description="Try adjusting your search.">
            <Link
              href="/listings"
              className="text-sm font-medium text-accent underline-offset-2 hover:underline hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm"
            >
              Clear filters
            </Link>
          </EmptyState>
        ) : (
          <EmptyState icon={PackageSearch} title="No listings yet.">
            <Link
              href={user ? "/listings/new" : "/signup"}
              className="text-sm font-medium text-accent underline-offset-2 hover:underline hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm"
            >
              Be the first to list a tool!
            </Link>
          </EmptyState>
        )
      ) : view === "map" ? (
        <ListingsMapViewLoader pins={mapPins} />
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              loggedIn={Boolean(user)}
              showFavorite={ownerIdByListingId.get(listing.id) !== user?.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}
