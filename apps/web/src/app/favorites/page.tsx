import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signImageUrls } from "@/lib/listings/storage";
import SavedListingsGrid from "@/components/listings/SavedListingsGrid";
import type { ListingCardData } from "@/components/listings/ListingCard";

// Route protection: server-side check, same pattern as /listings/mine and
// /profile.
export default async function FavoritesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirectTo=/favorites");
  }

  // Ordered by when it was saved, most recent first — this page's favorites
  // RLS policy ("Users can view their own favorites") already scopes this
  // to the caller, so no extra `.eq("user_id", ...)` is strictly required,
  // but it's included anyway for the same "defense-in-depth, don't rely on
  // RLS alone" reasoning this codebase applies to every other query.
  const { data: favoriteRows } = await supabase
    .from("favorites")
    .select("listing_id, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  const listingIds = (favoriteRows ?? []).map((f) => f.listing_id);

  // A favorited listing that's since been unpublished (and isn't this
  // viewer's own) simply won't come back from this select — `listings`'
  // own RLS ("Anyone can view published listings" OR "Owners can view
  // their own") already filters that out, so it's correctly omitted here
  // rather than erroring or showing a broken row.
  const { data: listingRows } =
    listingIds.length > 0
      ? await supabase
          .from("listings")
          .select("id, title, category, price_amount, price_unit, location")
          .in("id", listingIds)
      : { data: [] as { id: string; title: string; category: string; price_amount: number; price_unit: string; location: string }[] };

  // Re-sort to the favorites' own most-recently-saved order — the `.in()`
  // select above doesn't preserve `listingIds`' ordering.
  const orderIndexByListingId = new Map(listingIds.map((id, i) => [id, i]));
  const sortedListingRows = [...(listingRows ?? [])].sort(
    (a, b) =>
      (orderIndexByListingId.get(a.id) ?? 0) - (orderIndexByListingId.get(b.id) ?? 0),
  );

  const sortedListingIds = sortedListingRows.map((l) => l.id);
  const { data: covers } =
    sortedListingIds.length > 0
      ? await supabase
          .from("listing_images")
          .select("listing_id, storage_path")
          .in("listing_id", sortedListingIds)
          .eq("position", 0)
      : { data: [] as { listing_id: string; storage_path: string }[] };

  const urlByPath = await signImageUrls(
    supabase,
    (covers ?? []).map((c) => c.storage_path),
  );
  const coverByListingId = new Map(
    (covers ?? []).map((c) => [c.listing_id, urlByPath.get(c.storage_path) ?? null]),
  );

  const cards: ListingCardData[] = sortedListingRows.map((l) => ({
    ...l,
    coverUrl: coverByListingId.get(l.id) ?? null,
    isFavorited: true,
  }));

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-12">
      <div className="relative mb-8 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-primary/15 via-surface-muted to-accent/10 px-4 py-6 sm:px-6 sm:py-8">
        <div
          className="pointer-events-none absolute -top-16 -left-10 h-56 w-56 rounded-full bg-primary/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-16 -right-10 h-56 w-56 rounded-full bg-accent/20 blur-3xl"
          aria-hidden="true"
        />

        <h1 className="relative font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Saved listings
        </h1>
      </div>

      <SavedListingsGrid initialListings={cards} />
    </div>
  );
}
