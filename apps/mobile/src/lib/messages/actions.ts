/**
 * Chat mutations — port of apps/web/src/app/messages/actions.ts
 * (`startConversation`, `sendMessage`, `markConversationRead`), run
 * on-device against the RN Supabase client (same convention as
 * bookings/actions.ts). The M20 RLS policies + `conversations_enforce_columns`
 * trigger (00000000000010_chat.sql) are the real boundary; the participancy
 * re-checks below mirror web's defense-in-depth and produce its exact copy.
 */
import { supabase } from "@/lib/supabase/client";

export const MAX_MESSAGE_LENGTH = 2000;

const COPY = {
  sessionExpired: "Your session has expired. Please log in again.",
  noAccess: "You don't have access to this conversation.",
  blankBody: "Please write a message before sending.",
  tooLong: "Messages must be 2000 characters or fewer.",
  sendFailed: "Could not send your message. Please try again.",
  startFailed: "Could not open this conversation. Please try again.",
  ownListing: "This is your own listing.",
  listingMissing: "This listing is no longer available.",
};

export type ThreadMessage = { id: string; sender_id: string; body: string; created_at: string };

export type StartConversationState =
  | { status: "success"; conversationId: string }
  | { status: "error"; message: string };

export type SendMessageState = { status: "success"; data: ThreadMessage } | { status: "error"; message: string };

/**
 * Finds-or-creates the (listing, real owner, caller-as-renter) conversation.
 * `owner_id` is always re-derived from `listings`, never trusted from the
 * caller. Query-then-insert, with the `conversations_unique_key` unique
 * violation (23505) treated as "someone (e.g. a double tap) just created it
 * — re-select and use that one", exactly like web.
 */
export async function startConversation(listingId: string): Promise<StartConversationState> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { status: "error", message: COPY.sessionExpired };

    const { data: listing } = await supabase.from("listings").select("id, owner_id").eq("id", listingId).maybeSingle();
    if (!listing) return { status: "error", message: COPY.listingMissing };
    if (listing.owner_id === user.id) return { status: "error", message: COPY.ownListing };

    const findExisting = async () => {
      const { data } = await supabase
        .from("conversations")
        .select("id")
        .eq("listing_id", listingId)
        .eq("owner_id", listing.owner_id)
        .eq("renter_id", user.id)
        .maybeSingle();
      return data?.id ?? null;
    };

    const existingId = await findExisting();
    if (existingId) return { status: "success", conversationId: existingId };

    const { data: inserted, error } = await supabase
      .from("conversations")
      .insert({ listing_id: listingId, owner_id: listing.owner_id, renter_id: user.id })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") {
        const racedId = await findExisting();
        if (racedId) return { status: "success", conversationId: racedId };
      }
      console.error("startConversation: insert failed", error);
      return { status: "error", message: COPY.startFailed };
    }
    return { status: "success", conversationId: inserted.id };
  } catch (err) {
    console.error("startConversation: unexpected error", err);
    return { status: "error", message: COPY.startFailed };
  }
}

export async function sendMessage(conversationId: string, rawBody: string): Promise<SendMessageState> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { status: "error", message: COPY.sessionExpired };

    const { data: conversation } = await supabase
      .from("conversations")
      .select("id, owner_id, renter_id")
      .eq("id", conversationId)
      .maybeSingle();
    if (!conversation || (conversation.owner_id !== user.id && conversation.renter_id !== user.id)) {
      return { status: "error", message: COPY.noAccess };
    }

    const body = rawBody.trim();
    if (!body) return { status: "error", message: COPY.blankBody };
    if (body.length > MAX_MESSAGE_LENGTH) return { status: "error", message: COPY.tooLong };

    const { data: inserted, error } = await supabase
      .from("messages")
      .insert({ conversation_id: conversationId, sender_id: user.id, body })
      .select("id, sender_id, body, created_at")
      .single();

    if (error || !inserted) {
      console.error("sendMessage: insert failed", error);
      return { status: "error", message: COPY.sendFailed };
    }
    return { status: "success", data: inserted };
  } catch (err) {
    console.error("sendMessage: unexpected error", err);
    return { status: "error", message: COPY.sendFailed };
  }
}

/**
 * Moves the caller's OWN read cursor (`owner_last_read_at` or
 * `renter_last_read_at`) to now — the trigger rejects touching the other
 * party's column, so which one is picked must be derived from the row.
 * `userId` is passed in (already known from AuthProvider) to save a
 * `getUser()` network round-trip on every thread focus/incoming message.
 */
export async function markConversationRead(conversationId: string, userId: string): Promise<void> {
  try {
    const { data: conversation } = await supabase
      .from("conversations")
      .select("id, owner_id, renter_id")
      .eq("id", conversationId)
      .maybeSingle();
    if (!conversation || (conversation.owner_id !== userId && conversation.renter_id !== userId)) return;

    const now = new Date().toISOString();
    const { error } = await supabase
      .from("conversations")
      .update(conversation.owner_id === userId ? { owner_last_read_at: now } : { renter_last_read_at: now })
      .eq("id", conversationId);
    if (error) console.error("markConversationRead: update failed", error);
  } catch (err) {
    console.error("markConversationRead: unexpected error", err);
  }
}

/** Sums `my_conversation_unread_counts()` — the same single source of truth web's header badge uses. */
export async function fetchUnreadCounts(): Promise<Map<string, number>> {
  const { data, error } = await supabase.rpc("my_conversation_unread_counts");
  if (error) {
    console.error("my_conversation_unread_counts failed", error);
    return new Map();
  }
  return new Map(
    ((data ?? []) as { conversation_id: string; unread_count: number | string }[]).map((r) => [
      r.conversation_id,
      Number(r.unread_count),
    ]),
  );
}
