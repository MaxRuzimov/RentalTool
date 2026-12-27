"use server";

import { createClient } from "@/lib/supabase/server";

export type ToggleFavoriteState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "success"; favorited: boolean };

/**
 * Toggles whether the current user has favorited a listing: removes the
 * row if one already exists, inserts one if it doesn't. RLS's own
 * `user_id = auth.uid()` policies (00000000000011_favorites.sql) are the
 * real authorization boundary for both branches below — this action's own
 * auth check is what lets a logged-out/expired-session caller get a
 * friendly error instead of a silent RLS no-op, same convention as every
 * other Server Action in this codebase (e.g. createBookingRequest,
 * sendMessage).
 *
 * Returns the resulting favorited state (not void) so the calling Client
 * Component can self-correct its optimistic UI guess if it turns out to
 * have been wrong — e.g. a second browser tab toggled the same listing in
 * between this click and the request landing.
 *
 * No `revalidatePath` call: every call site manages its own optimistic
 * local state (the heart icon flips immediately in the client), and the
 * one page whose list of rows should shrink on unfavorite (`/favorites`)
 * does that itself client-side rather than via a full server round-trip —
 * same reasoning as `markConversationRead`'s "no already-rendered page to
 * invalidate from inside a client-driven action" comment.
 */
export async function toggleFavorite(listingId: string): Promise<ToggleFavoriteState> {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: "Your session has expired. Please log in again." };
    }

    const { data: existing } = await supabase
      .from("favorites")
      .select("user_id")
      .eq("user_id", user.id)
      .eq("listing_id", listingId)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from("favorites")
        .delete()
        .eq("user_id", user.id)
        .eq("listing_id", listingId);

      if (error) {
        console.error("toggleFavorite: delete failed", error);
        return { status: "error", message: "Could not update your saved listings. Please try again." };
      }

      return { status: "success", favorited: false };
    }

    const { error } = await supabase
      .from("favorites")
      .insert({ user_id: user.id, listing_id: listingId });

    if (error) {
      // 23505 = unique-violation on the (user_id, listing_id) primary key —
      // a race with another tab/request that favorited the same listing
      // between this action's own select and insert above. Treat as
      // success (the end state the caller wanted — "favorited" — is
      // already true), same "re-select and proceed" race-safety convention
      // as startConversation's unique-constraint handling.
      if (error.code === "23505") {
        return { status: "success", favorited: true };
      }
      console.error("toggleFavorite: insert failed", error);
      return { status: "error", message: "Could not update your saved listings. Please try again." };
    }

    return { status: "success", favorited: true };
  } catch (err) {
    console.error("toggleFavorite: unexpected error", err);
    return { status: "error", message: "Could not update your saved listings. Please try again." };
  }
}
