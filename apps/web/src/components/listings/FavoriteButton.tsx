"use client";

import Link from "next/link";
import { Heart } from "lucide-react";
import { type MouseEvent, useState, useTransition } from "react";
import { toggleFavorite } from "@/app/listings/favorites-actions";

type FavoriteButtonProps = {
  listingId: string;
  initialFavorited: boolean;
  loggedIn: boolean;
  loginRedirectTo: string;
  /**
   * "card": a circular overlay button meant to sit absolutely-positioned on
   * top of a photo inside a `<Link>` (ListingCard) — bigger hit target,
   * blurred surface chip.
   * "detail": an inline circular button next to the listing title on the
   * detail page — same visual language, not absolutely positioned.
   */
  variant?: "card" | "detail";
  /**
   * Fires after a toggle actually lands (success only — a failed toggle
   * calls back with the reverted value, i.e. "nothing changed"). Lets
   * `/favorites` remove a card from its own list the moment it's
   * unfavorited, without that page re-fetching from the server.
   */
  onToggled?: (favorited: boolean) => void;
};

const SHELL_CLASSNAME: Record<"card" | "detail", string> = {
  card: "absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-surface/80 backdrop-blur-md shadow-[0_1px_3px_rgba(0,0,0,0.08),0_4px_12px_-2px_rgba(0,0,0,0.12)] transition-transform duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  detail:
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface/70 backdrop-blur-md shadow-sm transition-transform duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
};

/**
 * Heart/bookmark toggle, used on both the browse-grid `ListingCard` and the
 * listing detail page. Optimistic: flips immediately on click, then
 * self-corrects from `toggleFavorite`'s returned state (e.g. a race with a
 * second tab) or reverts on failure — same optimistic-then-reconcile shape
 * as this codebase's other client-driven mutations.
 *
 * When logged out, renders as a plain link to `/login` (same
 * `redirectTo` convention as `RequestToRentForm`'s logged-out branch)
 * rather than a button that would silently fail server-side.
 */
export default function FavoriteButton({
  listingId,
  initialFavorited,
  loggedIn,
  loginRedirectTo,
  variant = "card",
  onToggled,
}: FavoriteButtonProps) {
  const [favorited, setFavorited] = useState(initialFavorited);
  const [isPending, startTransition] = useTransition();

  const shellClassName = SHELL_CLASSNAME[variant];
  const iconClassName = favorited ? "text-primary" : "text-zinc-500 dark:text-zinc-300";

  if (!loggedIn) {
    return (
      <Link
        href={`/login?redirectTo=${encodeURIComponent(loginRedirectTo)}`}
        // Cards wrap their whole content in a <Link> to the listing detail
        // page (ListingCard) — stop the click from also bubbling up to
        // that outer link and navigating there instead of to /login.
        onClick={(e) => e.stopPropagation()}
        aria-label="Log in to save this listing"
        className={shellClassName}
      >
        <Heart className={`h-[18px] w-[18px] ${iconClassName}`} aria-hidden="true" />
      </Link>
    );
  }

  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (isPending) return;

    const next = !favorited;
    setFavorited(next);

    startTransition(async () => {
      const result = await toggleFavorite(listingId);
      if (result.status === "success") {
        setFavorited(result.favorited);
        onToggled?.(result.favorited);
      } else {
        // Revert the optimistic guess — this app has no generic toast
        // system to surface a message through for a small inline control
        // like this one, so the failure is logged and the heart just
        // silently snaps back to its last known-good state.
        setFavorited(!next);
        if (result.status === "error") {
          console.error("FavoriteButton: toggleFavorite failed", result.message);
        }
      }
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={favorited}
      aria-label={favorited ? "Remove from saved listings" : "Save this listing"}
      className={shellClassName}
    >
      <Heart
        className={`h-[18px] w-[18px] ${iconClassName}`}
        aria-hidden="true"
        fill={favorited ? "currentColor" : "none"}
        strokeWidth={2}
      />
    </button>
  );
}
