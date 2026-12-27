import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { RealtimeChannel } from "@supabase/supabase-js";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Avatar from "@/components/Avatar";
import EmptyState from "@/components/EmptyState";
import PrimaryButton from "@/components/PrimaryButton";
import { Fonts, Radius, Spacing, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { useAuth } from "@/lib/auth/AuthProvider";
import {
  MAX_MESSAGE_LENGTH,
  markConversationRead,
  sendMessage,
  type ThreadMessage,
} from "@/lib/messages/actions";
import { ensureRealtimeAuth } from "@/lib/messages/realtime";
import { formatMessageTime } from "@/lib/messages/time";
import { useUnreadMessages } from "@/lib/messages/UnreadMessagesProvider";
import { supabase } from "@/lib/supabase/client";

type ConversationInfo = {
  id: string;
  listing_id: string;
  owner_id: string;
  renter_id: string;
  listings: { title: string } | null;
};

type LoadState =
  | { status: "loading" }
  | { status: "notFound" }
  | {
      status: "ready";
      conversation: ConversationInfo;
      other: { full_name: string | null; avatar_url: string | null } | null;
    };

/**
 * Chat thread (M22) — port of apps/web/src/app/messages/[id]/page.tsx +
 * components/messages/MessageThread.tsx.
 *
 * - Participancy is re-verified before rendering (RLS already hides other
 *   people's conversations; this just shows a clean "not found").
 * - Live updates: Supabase Realtime `postgres_changes` INSERTs on
 *   `public.messages`, filtered to this conversation — subscribed only
 *   after `ensureRealtimeAuth()` (see that helper for the silent-anon-join
 *   race web hit in M20). Messages are de-duped by id, so the optimistic
 *   append of our own send and its realtime echo never double-render.
 * - Mark-as-read (web's `markConversationRead`): on focus, whenever a new
 *   message from the other party arrives while the thread is open, and on
 *   blur — then the shared unread counts are refreshed so the tab badge
 *   drops immediately.
 * - Plain text only, 2000-char cap (matches the DB constraint and web's
 *   deliberate no-attachments scope). Bodies render as plain `<Text>` —
 *   no markup interpretation, so nothing to inject.
 *
 * Concept B: bubbles stay `rounded-2xl` (the spec's chat-bubble exception —
 * universal convention beats the signature shape here), orange for mine,
 * surface-muted for theirs; composer uses the §B.6 input + primary kit.
 */
export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { user } = useAuth();
  const { refresh, setActiveConversationId } = useUnreadMessages();
  const userId = user?.id ?? null;

  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seenIds = useRef<Set<string>>(new Set());
  const focusedRef = useRef(false);

  const markRead = useCallback(async () => {
    if (!userId) return;
    await markConversationRead(id, userId);
    await refresh();
  }, [id, userId, refresh]);

  // Initial load.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    (async () => {
      const { data: conversationData } = await supabase
        .from("conversations")
        .select("id, listing_id, owner_id, renter_id, listings(title)")
        .eq("id", id)
        .maybeSingle();
      const conversation = conversationData as unknown as ConversationInfo | null;

      if (!conversation || (conversation.owner_id !== userId && conversation.renter_id !== userId)) {
        if (active) setState({ status: "notFound" });
        return;
      }

      const { data: messageRows } = await supabase
        .from("messages")
        .select("id, sender_id, body, created_at")
        .eq("conversation_id", id)
        .order("created_at", { ascending: true });

      const otherId = conversation.owner_id === userId ? conversation.renter_id : conversation.owner_id;
      const { data: other } = await supabase
        .from("public_profiles")
        .select("full_name, avatar_url")
        .eq("id", otherId)
        .maybeSingle();

      if (!active) return;
      const rows = (messageRows ?? []) as ThreadMessage[];
      // Merge rather than overwrite: a realtime row may already have landed.
      setMessages((prev) => {
        const merged = [...rows];
        for (const m of prev) if (!rows.some((r) => r.id === m.id)) merged.push(m);
        merged.forEach((m) => seenIds.current.add(m.id));
        return merged.sort((a, b) => a.created_at.localeCompare(b.created_at));
      });
      setState({ status: "ready", conversation, other: other ?? null });
    })();
    return () => {
      active = false;
    };
  }, [id, userId]);

  // Live subscription, scoped to this conversation.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let channel: RealtimeChannel | null = null;

    (async () => {
      try {
        await ensureRealtimeAuth();
      } catch (err) {
        console.error("ConversationScreen: realtime auth failed", err);
      }
      if (!active) return;
      channel = supabase
        .channel(`messages:conversation:${id}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` },
          (payload) => {
            const row = payload.new as ThreadMessage;
            if (seenIds.current.has(row.id)) return;
            seenIds.current.add(row.id);
            setMessages((prev) => [...prev, row]);
            if (row.sender_id !== userId && focusedRef.current) markRead();
          },
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.error("ConversationScreen: realtime subscription failed", status);
          }
        });
    })();

    return () => {
      active = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, [id, userId, markRead]);

  // Focus/blur: tell the unread provider which thread is open, and move
  // the read cursor both when arriving and when leaving.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      setActiveConversationId(id);
      markRead();
      return () => {
        focusedRef.current = false;
        setActiveConversationId(null);
        markRead();
      };
    }, [id, markRead, setActiveConversationId]),
  );

  async function handleSend() {
    const trimmed = body.trim();
    if (!trimmed || trimmed.length > MAX_MESSAGE_LENGTH || sending) return;
    setSending(true);
    setError(null);
    const result = await sendMessage(id, trimmed);
    setSending(false);
    if (result.status === "error") {
      setError(result.message);
      return;
    }
    if (!seenIds.current.has(result.data.id)) {
      seenIds.current.add(result.data.id);
      setMessages((prev) => [...prev, result.data]);
    }
    setBody("");
  }

  // Inverted list keeps the newest message pinned to the bottom, above the composer.
  const inverted = useMemo(() => [...messages].reverse(), [messages]);

  if (state.status === "loading") {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: "" }} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (state.status === "notFound") {
    return (
      <View style={[styles.center, { backgroundColor: colors.background, padding: Spacing.lg }]}>
        <Stack.Screen options={{ title: "" }} />
        <EmptyState icon="message-off-outline" title="Conversation not found." description="You don't have access to this conversation.">
          <PrimaryButton title="Back to messages" variant="outline" onPress={() => router.replace("/messages")} />
        </EmptyState>
      </View>
    );
  }

  const otherName = state.other?.full_name || "A RentalTool user";
  const listingTitle = state.conversation.listings?.title || "View listing";
  const canSend = Boolean(body.trim()) && body.length <= MAX_MESSAGE_LENGTH && !sending;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      <Stack.Screen
        options={{
          headerTitle: () => (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${otherName}, about ${listingTitle}. View listing`}
              onPress={() =>
                router.push({ pathname: "/browse/[id]", params: { id: state.conversation.listing_id } })
              }
              style={styles.headerTitle}
            >
              <Avatar url={state.other?.avatar_url} name={otherName} size={34} />
              <View style={{ flexShrink: 1 }}>
                <Text numberOfLines={1} style={{ fontFamily: Fonts.display, fontSize: 16, color: colors.foreground }}>
                  {otherName}
                </Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: colors.muted }}>
                  {listingTitle}
                </Text>
              </View>
            </Pressable>
          ),
        }}
      />

      <FlatList
        data={inverted}
        inverted={messages.length > 0}
        keyExtractor={(m) => m.id}
        style={{ backgroundColor: withAlpha(colors.surfaceMuted, 0.6) }}
        contentContainerStyle={styles.messageList}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={{ color: colors.muted, fontSize: 14, textAlign: "center", marginTop: Spacing.xxl }}>
            No messages yet — say hello.
          </Text>
        }
        renderItem={({ item }) => {
          const mine = item.sender_id === userId;
          return (
            <View style={[styles.bubbleRow, { justifyContent: mine ? "flex-end" : "flex-start" }]}>
              <View
                style={[
                  styles.bubble,
                  mine
                    ? { backgroundColor: colors.primary }
                    : { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
                ]}
              >
                <Text selectable style={{ color: mine ? colors.primaryForeground : colors.foreground, fontSize: 15, lineHeight: 20 }}>
                  {item.body}
                </Text>
                <Text
                  style={{
                    marginTop: 4,
                    fontSize: 11,
                    textAlign: mine ? "right" : "left",
                    color: mine ? withAlpha(colors.primaryForeground, 0.75) : colors.muted,
                  }}
                >
                  {formatMessageTime(item.created_at)}
                </Text>
              </View>
            </View>
          );
        }}
      />

      <View
        style={[
          styles.composer,
          { borderTopColor: colors.border, backgroundColor: colors.background, paddingBottom: Math.max(insets.bottom, Spacing.md) },
        ]}
      >
        {error && <Text style={{ color: colors.error, fontSize: 13 }}>{error}</Text>}
        <View style={styles.composerRow}>
          <TextInput
            value={body}
            onChangeText={setBody}
            maxLength={MAX_MESSAGE_LENGTH}
            multiline
            placeholder="Write a message…"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Message"
            style={[
              styles.input,
              { borderColor: colors.border, backgroundColor: withAlpha(colors.surface, 0.6), color: colors.foreground },
            ]}
          />
          <Pressable
            onPress={handleSend}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel={sending ? "Sending" : "Send"}
            accessibilityState={{ disabled: !canSend, busy: sending }}
            style={({ pressed }) => [
              styles.send,
              {
                backgroundColor: pressed ? colors.primaryHover : colors.primary,
                opacity: canSend ? 1 : 0.5,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              },
            ]}
          >
            {sending ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <MaterialCommunityIcons name="send" size={20} color={colors.primaryForeground} />
            )}
          </Pressable>
        </View>
        <Text style={{ color: colors.muted, fontSize: 11, textAlign: "right" }}>
          {body.length}/{MAX_MESSAGE_LENGTH}
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  headerTitle: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, maxWidth: 260 },
  messageList: { padding: Spacing.lg, gap: Spacing.sm, flexGrow: 1 },
  bubbleRow: { flexDirection: "row" },
  bubble: {
    maxWidth: "78%",
    borderRadius: Radius.inner,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    gap: 4,
  },
  composerRow: { flexDirection: "row", alignItems: "flex-end", gap: Spacing.sm },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm + 3,
    paddingBottom: Spacing.sm + 3,
    fontSize: 15,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: Radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
});
