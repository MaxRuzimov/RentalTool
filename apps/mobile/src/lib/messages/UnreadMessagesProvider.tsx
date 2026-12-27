import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useAuth } from "@/lib/auth/AuthProvider";
import { supabase } from "@/lib/supabase/client";
import { fetchUnreadCounts } from "@/lib/messages/actions";
import { ensureRealtimeAuth } from "@/lib/messages/realtime";

/**
 * App-wide unread-message state — mobile equivalent of web's
 * MessagesNavLink (apps/web/src/components/messages/MessagesNavLink.tsx).
 * Backs the Messages tab's medallion badge and the inbox's per-row badges
 * from ONE source of truth: `my_conversation_unread_counts()`.
 *
 * Live updates: one unfiltered realtime subscription to `messages` INSERTs
 * (RLS scopes the changefeed to conversations the user participates in —
 * empirically verified for web in M20, same server-side boundary here).
 * Rather than incrementing a local delta like web, every incoming message
 * from someone else simply re-fetches the counts — always exact, and cheap
 * at this app's scale. `messageEvent` ticks on every insert so the inbox can
 * refresh its previews/order. Counts are also refreshed when the app
 * returns to the foreground (realtime events aren't delivered while
 * backgrounded).
 *
 * `setActiveConversationId` lets the open thread screen suppress the badge
 * bump for the conversation the user is already reading (web skips its
 * toast/badge by pathname the same way); the thread marks itself read and
 * calls `refresh()` instead.
 */
type UnreadContextValue = {
  totalUnread: number;
  unreadByConversation: Map<string, number>;
  messageEvent: number;
  refresh: () => Promise<void>;
  setActiveConversationId: (id: string | null) => void;
};

const UnreadContext = createContext<UnreadContextValue>({
  totalUnread: 0,
  unreadByConversation: new Map(),
  messageEvent: 0,
  refresh: async () => {},
  setActiveConversationId: () => {},
});

type IncomingMessageRow = { id: string; conversation_id: string; sender_id: string };

export function UnreadMessagesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [unreadByConversation, setUnreadByConversation] = useState<Map<string, number>>(new Map());
  const [messageEvent, setMessageEvent] = useState(0);
  const activeConversationRef = useRef<string | null>(null);
  // Read by `refresh` (a stable callback) so a late response for a user who
  // has since logged out is dropped. Synced in an effect declared before the
  // subscription effect below, so it's current before that effect runs.
  const userIdRef = useRef<string | null>(userId);
  useEffect(() => {
    userIdRef.current = userId;
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!userIdRef.current) {
      setUnreadByConversation(new Map());
      return;
    }
    const counts = await fetchUnreadCounts();
    if (userIdRef.current) setUnreadByConversation(counts);
  }, []);

  useEffect(() => {
    if (!userId) {
      setUnreadByConversation(new Map());
      return;
    }

    let active = true;
    let channel: RealtimeChannel | null = null;
    refresh();

    (async () => {
      try {
        await ensureRealtimeAuth();
      } catch (err) {
        console.error("UnreadMessagesProvider: realtime auth failed", err);
      }
      if (!active) return;
      channel = supabase
        .channel(`messages:unread-watch:${userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
          if (!active) return;
          const row = payload.new as IncomingMessageRow;
          setMessageEvent((n) => n + 1);
          if (row.sender_id === userId) return;
          if (activeConversationRef.current === row.conversation_id) return;
          refresh();
        })
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.error("UnreadMessagesProvider: realtime subscription failed", status);
          }
        });
    })();

    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });

    return () => {
      active = false;
      appStateSub.remove();
      if (channel) supabase.removeChannel(channel);
    };
  }, [userId, refresh]);

  const setActiveConversationId = useCallback((id: string | null) => {
    activeConversationRef.current = id;
  }, []);

  const value = useMemo<UnreadContextValue>(() => {
    let totalUnread = 0;
    for (const n of unreadByConversation.values()) totalUnread += n;
    return { totalUnread, unreadByConversation, messageEvent, refresh, setActiveConversationId };
  }, [unreadByConversation, messageEvent, refresh, setActiveConversationId]);

  return <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>;
}

export function useUnreadMessages() {
  return useContext(UnreadContext);
}
