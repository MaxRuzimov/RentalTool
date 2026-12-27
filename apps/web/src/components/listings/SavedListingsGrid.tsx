"use client";

import { useState } from "react";
import { Heart } from "lucide-react";
import Link from "next/link";
import ListingCard, { type ListingCardData } from "./ListingCard";
import EmptyState from "@/components/ui/EmptyState";

/**
 * Client wrapper for `/favorites` (spec: optimistic UI, a saved listing
 * should disappear from this page the moment it's unfavorited, not require
 * a reload). Holds its own copy of the initial server-fetched list and
 * removes a card locally when `ListingCard`'s `onFavoriteChange` reports
 * `false` — the server round-trip itself already happened inside
 * `FavoriteButton`/`toggleFavorite`, this is purely "stop rendering a row
 * whose own heart we already know is now unfilled."
 */
export default function SavedListingsGrid({
  initialListings,
}: {
  initialListings: ListingCardData[];
}) {
  const [listings, setListings] = useState(initialListings);

  if (listings.length === 0) {
    return (
      <EmptyState icon={Heart} title="You haven't saved any listings yet.">
        <Link
          href="/listings"
          className="text-sm font-medium text-accent underline-offset-2 hover:underline hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm"
        >
          Browse listings
        </Link>
      </EmptyState>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {listings.map((listing) => (
        <ListingCard
          key={listing.id}
          listing={listing}
          loggedIn
          onFavoriteChange={(favorited) => {
            if (!favorited) {
              setListings((current) => current.filter((l) => l.id !== listing.id));
            }
          }}
        />
      ))}
    </div>
  );
}
