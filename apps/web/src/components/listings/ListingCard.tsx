import Link from "next/link";
import { categoryLabel, formatPrice } from "@/lib/listings/categories";
import { categoryIcon } from "@/lib/listings/categoryIcons";
import ImagePlaceholder from "./ImagePlaceholder";
import FavoriteButton from "./FavoriteButton";

export type ListingCardData = {
  id: string;
  title: string;
  category: string;
  price_amount: number;
  price_unit: string;
  location: string;
  coverUrl: string | null;
  /** Favorites feature: whether the *current viewer* has saved this
   * listing. Optional/undefined wherever a caller never computes it (e.g.
   * `/listings/mine`'s `MyListingCard`, which doesn't render a heart at
   * all) — only `ListingCard` itself reads this field. */
  isFavorited?: boolean;
};

/**
 * Public card used on `/listings` (spec §5.4) — whole card links to detail.
 * Concept B "Signal" §B.3/§B.6/§B.7: a soft `rounded-[1.75rem]` shell (no
 * border, two-layer ambient shadow) with a circular price **medallion**
 * overlapping the photo/content boundary — the shape breaks the card's own
 * edge (`-bottom-4`) rather than sitting flush inside it.
 *
 * `showFavorite` defaults to true; callers pass `false` to omit the heart
 * entirely rather than rendering it disabled/non-functional — used for a
 * viewer's own listing, where favoriting your own tool isn't a useful
 * action (not worth blocking server-side, just not surfaced in this UI).
 */
export default function ListingCard({
  listing,
  loggedIn = false,
  showFavorite = true,
  onFavoriteChange,
}: {
  listing: ListingCardData;
  loggedIn?: boolean;
  showFavorite?: boolean;
  /** See `FavoriteButton`'s `onToggled` — used by `/favorites` to drop a
   * card from its own list the moment it's unfavorited. */
  onFavoriteChange?: (favorited: boolean) => void;
}) {
  const [amount, unit] = formatPrice(listing.price_amount, listing.price_unit).split(" / ");
  // `price_amount` has no upper bound at the input/validation/DB layer, so an
  // unusually large value (e.g. "$9999.99") must never be allowed to break
  // the medallion's fixed 56px circle — drop a font-size step past a rough
  // length threshold, on top of the `truncate`/`overflow-hidden` guard below
  // that caps it regardless of how long the string ends up being.
  const amountIsLong = amount.length > 6;

  return (
    <Link
      href={`/listings/${listing.id}`}
      className="group relative flex flex-col overflow-hidden rounded-[1.75rem] bg-surface shadow-[0_1px_3px_rgba(0,0,0,0.06),0_8px_24px_-4px_rgba(0,0,0,0.08)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.015] hover:shadow-[0_4px_8px_rgba(0,0,0,0.08),0_16px_40px_-8px_rgba(0,0,0,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {listing.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={listing.coverUrl} alt="" className="aspect-[4/3] w-full object-cover" />
      ) : (
        <ImagePlaceholder icon={categoryIcon(listing.category)} className="aspect-[4/3] w-full" />
      )}

      {showFavorite && (
        <FavoriteButton
          listingId={listing.id}
          initialFavorited={listing.isFavorited ?? false}
          loggedIn={loggedIn}
          loginRedirectTo="/listings"
          variant="card"
          onToggled={onFavoriteChange}
        />
      )}

      <div
        className="absolute -bottom-4 right-4 flex h-14 w-14 flex-col items-center justify-center overflow-hidden rounded-full bg-primary px-1 text-center text-primary-foreground ring-4 ring-background shadow-md transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110"
        aria-hidden="true"
      >
        <span
          className={`inline-block max-w-full truncate font-display font-bold leading-none ${amountIsLong ? "text-[10px]" : "text-xs"}`}
        >
          {amount}
        </span>
        <span className="inline-block max-w-full truncate text-[9px] font-medium leading-none">
          /{unit}
        </span>
      </div>

      <div className="flex flex-col gap-1 pb-6 pt-4 px-4">
        <h3 className="truncate text-sm font-semibold text-foreground">{listing.title}</h3>
        {/* The medallion above is `aria-hidden` (it's a decorative, animated
            badge, not the primary way this price is conveyed) — this keeps
            the price announced to screen readers without a visible
            duplicate, so removing/hiding the medallion never drops price
            info from the accessibility tree (spec §0's unchanged-a11y
            baseline). */}
        <p className="sr-only">{formatPrice(listing.price_amount, listing.price_unit)}</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{listing.location}</p>
        <p className="text-xs text-zinc-400 dark:text-zinc-500">
          {categoryLabel(listing.category)}
        </p>
      </div>
    </Link>
  );
}
