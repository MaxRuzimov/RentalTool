import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signImageUrls, signVideoUrl } from "@/lib/listings/storage";
import { categoryLabel, formatPrice } from "@/lib/listings/categories";
import { categoryIcon } from "@/lib/listings/categoryIcons";
import ImagePlaceholder from "@/components/listings/ImagePlaceholder";
import FavoriteButton from "@/components/listings/FavoriteButton";
import OwnerAvatar from "@/components/listings/OwnerAvatar";
import ListingLocationMapLoader from "@/components/listings/ListingLocationMapLoader";
import RequestToRentForm from "@/components/bookings/RequestToRentForm";
import StarRating from "@/components/reviews/StarRating";
import ReviewsList, { type ReviewListItem } from "@/components/reviews/ReviewsList";
import { startConversation } from "@/app/messages/actions";

// Public page (spec §5.5): RLS's "Anyone can view published listings" policy
// (plus the owner-only policy, for the owner's own view) is what actually
// authorizes this select — a listing that doesn't exist or isn't published
// (and isn't the viewer's own) simply comes back null here, which maps to a
// real 404 via notFound().
export default async function ListingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ photoError?: string; videoError?: string }>;
}) {
  const { id } = await params;
  const { photoError, videoError } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: listing } = await supabase
    .from("listings")
    .select(
      "id, owner_id, title, description, category, price_amount, price_unit, location, lat, lng",
    )
    .eq("id", id)
    .maybeSingle();

  if (!listing) {
    notFound();
  }

  const { data: images } = await supabase
    .from("listing_images")
    .select("storage_path")
    .eq("listing_id", id)
    .order("position", { ascending: true });

  const urlByPath = await signImageUrls(
    supabase,
    (images ?? []).map((img) => img.storage_path),
  );
  const photoUrls = (images ?? [])
    .map((img) => urlByPath.get(img.storage_path))
    .filter((url): url is string => Boolean(url));

  // M16: the listing's single optional video (spec §5). Omitted entirely on
  // the page if there's no row — unlike photos, there's no "empty" video
  // placeholder.
  const { data: videoRow } = await supabase
    .from("listing_videos")
    .select("storage_path")
    .eq("listing_id", id)
    .maybeSingle();

  const videoUrl = videoRow ? await signVideoUrl(supabase, videoRow.storage_path) : null;

  const { data: owner } = await supabase
    .from("public_profiles")
    .select("full_name, avatar_url, city")
    .eq("id", listing.owner_id)
    .maybeSingle();

  const isOwner = user?.id === listing.owner_id;

  // Favorites feature: whether the current viewer has already saved this
  // listing — only queried for a logged-in non-owner (mirrors the heart's
  // own owner-hiding decision below; no point asking for the owner's own
  // favorite state since the heart never renders for them).
  let isFavorited = false;
  if (user && !isOwner) {
    const { data: favoriteRow } = await supabase
      .from("favorites")
      .select("user_id")
      .eq("user_id", user.id)
      .eq("listing_id", id)
      .maybeSingle();
    isFavorited = Boolean(favoriteRow);
  }

  // M15 (spec §2.3): approved-booking date ranges for the "Unavailable
  // dates" callout + client-side overlap validation in RequestToRentForm.
  // Only fetched for the non-owner branch — the owner-of-own-listing branch
  // (§3.1.C below) never renders RequestToRentForm at all, so there's
  // nothing to pass it. Fail open on error (empty array + a logged error),
  // same convention as this page's own photoError handling above: a missing
  // client-side hint degrades the UX for one page load, it never allows an
  // actual double-booking — the server-side checkpoints in
  // createBookingRequest/approveBooking (unchanged by this milestone) remain
  // the real source of truth.
  let unavailableRows: { start_date: string; end_date: string }[] = [];
  if (!isOwner) {
    const { data, error } = await supabase.rpc("listing_approved_booking_ranges", {
      p_listing_id: id,
    });
    if (error) {
      console.error("listing_approved_booking_ranges failed", error);
    } else {
      unavailableRows = data ?? [];
    }
  }

  // Reviews (spec §6): one query for the ordered list, joined to
  // public_profiles for the reviewer's display name (same view used for the
  // owner block above — no new profile-visibility surface); the aggregate
  // average/count is derived client-side from that same result set rather
  // than a second round trip, since M6 has no pagination (spec §6.2) so the
  // full list is already in hand.
  const { data: reviewRows } = await supabase
    .from("reviews")
    .select("id, rating, comment, created_at, renter_id")
    .eq("listing_id", id)
    .order("created_at", { ascending: false });

  const reviewerIds = [...new Set((reviewRows ?? []).map((r) => r.renter_id))];
  const { data: reviewers } =
    reviewerIds.length > 0
      ? await supabase.from("public_profiles").select("id, full_name").in("id", reviewerIds)
      : { data: [] as { id: string; full_name: string | null }[] };
  const nameByReviewerId = new Map((reviewers ?? []).map((r) => [r.id, r.full_name]));

  const reviews: ReviewListItem[] = (reviewRows ?? []).map((r) => ({
    id: r.id,
    rating: r.rating,
    comment: r.comment,
    createdAt: r.created_at,
    reviewerName: nameByReviewerId.get(r.renter_id) ?? null,
  }));

  const reviewCount = reviews.length;
  const averageRating =
    reviewCount > 0 ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount : 0;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-12">
      {photoError && (
        <p className="mb-4 text-sm text-danger">
          Listing saved, but one or more photos failed to upload. You can add photos from the
          edit page.
        </p>
      )}

      {videoError && (
        <p className="mb-4 text-sm text-danger">
          Listing saved, but the video failed to upload. You can add a video from the edit page.
        </p>
      )}

      <div className="relative">
        {photoUrls.length > 0 ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrls[0]}
            alt=""
            className="aspect-video w-full rounded-[1.75rem] object-cover"
          />
        ) : (
          <ImagePlaceholder
            icon={categoryIcon(listing.category)}
            className="aspect-video w-full rounded-[1.75rem]"
          />
        )}

        {/* Concept B "Signal" §B.3/§B.7: the average-star-rating as a
            circular medallion that breaks out of the hero image's own
            bottom edge — same "ring-4 ring-background" overlap language as
            the browse card's price medallion, rather than plain inline
            stars+text. */}
        {reviewCount > 0 && (
          <div className="absolute -bottom-4 left-6 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-surface text-foreground ring-4 ring-background shadow-md">
            <span className="font-display text-sm font-bold leading-none">{averageRating.toFixed(1)}</span>
            <span className="scale-[0.55]">
              <StarRating rating={averageRating} size="sm" />
            </span>
          </div>
        )}
      </div>

      {photoUrls.length > 1 && (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {photoUrls.slice(1).map((url) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={url} src={url} alt="" className="h-20 w-20 shrink-0 rounded-lg object-cover" />
          ))}
        </div>
      )}

      {videoUrl && (
        <video
          controls
          preload="metadata"
          src={videoUrl}
          className="mt-4 aspect-video w-full rounded-[1.75rem] bg-black"
        />
      )}

      <div className={`flex items-start justify-between gap-4 ${reviewCount > 0 ? "mt-8" : "mt-6"}`}>
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          {listing.title}
        </h1>
        <div className="flex shrink-0 items-center gap-3">
          {/* Never rendered for the listing's own owner — same
              owner-hiding convention as the "Message owner" button below;
              favoriting your own tool isn't a useful action. */}
          {!isOwner && (
            <FavoriteButton
              listingId={listing.id}
              initialFavorited={isFavorited}
              loggedIn={Boolean(user)}
              loginRedirectTo={`/listings/${listing.id}`}
              variant="detail"
            />
          )}
          {isOwner && (
            <Link
              href={`/listings/${listing.id}/edit`}
              className="text-sm font-medium text-accent underline-offset-2 hover:underline hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm"
            >
              Edit listing
            </Link>
          )}
        </div>
      </div>

      <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
        {categoryLabel(listing.category)} · {listing.location}
      </p>

      {reviewCount === 0 && (
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">No reviews yet</p>
      )}

      {/* Concept B §B.7: a soft gradient-tint band, not a hard solid block —
          "glass over gradient" language, consistent with the rest of this
          concept's color usage (§B.2). */}
      <div className="mt-4 rounded-2xl bg-gradient-to-r from-primary/10 to-transparent px-5 py-4">
        <p className="font-display text-2xl font-bold text-foreground">
          {formatPrice(listing.price_amount, listing.price_unit)}
        </p>
      </div>

      <h2 className="mt-6 text-lg font-semibold text-foreground">Description</h2>
      <p className="mt-2 whitespace-pre-line text-sm text-foreground">{listing.description}</p>

      {listing.lat != null && listing.lng != null && (
        <div className="mt-8 rounded-[1.75rem] bg-surface/70 p-6 backdrop-blur-md shadow-sm">
          <h2 className="text-lg font-semibold text-foreground">Location</h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Approximate area shown for privacy — message the owner for exact pickup details.
          </p>
          <div className="mt-3">
            <ListingLocationMapLoader
              lat={listing.lat}
              lng={listing.lng}
              title={listing.title}
              location={listing.location}
            />
          </div>
        </div>
      )}

      <div className="mt-8 rounded-[1.75rem] bg-surface/70 p-6 backdrop-blur-md shadow-sm">
        <h2 className="text-lg font-semibold text-foreground">Owner</h2>
        <div className="mt-3 flex items-center gap-3">
          {owner?.avatar_url ? <OwnerAvatar url={owner.avatar_url} /> : null}
          <div>
            <p className="text-sm font-medium text-foreground">
              {owner?.full_name || "A tool owner on RentalTool"}
            </p>
            {owner?.city && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{owner.city}</p>
            )}
          </div>
        </div>

        {/* M20 (chat-spec §3.1): never rendered for the listing's own owner
            — a "message yourself" button would be meaningless, same
            isOwner-gating convention as the "Edit listing" link above and
            the booking form's owner branch below. */}
        {!isOwner && (
          <form action={startConversation.bind(null, listing.id)} className="mt-3">
            <button
              type="submit"
              className="inline-flex items-center justify-center rounded-full border border-line bg-surface/70 backdrop-blur-md px-6 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background h-10"
            >
              Message {owner?.full_name || "the owner"}
            </button>
          </form>
        )}
      </div>

      <div className="mt-6">
        {isOwner ? (
          // Spec §3.1.C: an owner requesting their own tool is meaningless
          // (and the server action rejects it anyway as a backstop) — a
          // small note in the same vertical slot, with a link to where
          // they'd actually manage requests on this listing.
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            This is your listing.{" "}
            <Link
              href="/bookings/owner-requests"
              className="font-medium text-accent underline-offset-2 hover:underline hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm"
            >
              View requests
            </Link>
          </p>
        ) : (
          <RequestToRentForm
            listingId={listing.id}
            priceAmount={listing.price_amount}
            priceUnit={listing.price_unit}
            loggedIn={Boolean(user)}
            loginRedirectTo={`/listings/${listing.id}`}
            unavailableRanges={unavailableRows.map((r) => ({
              startDate: r.start_date,
              endDate: r.end_date,
            }))}
          />
        )}
      </div>

      <div className="mt-10 border-t border-line-strong pt-6">
        <ReviewsList reviews={reviews} />
      </div>
    </div>
  );
}
