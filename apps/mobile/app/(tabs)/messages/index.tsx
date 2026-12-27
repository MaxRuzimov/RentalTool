import { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Avatar from "@/components/Avatar";
import Card from "@/components/Card";
import EmptyState from "@/components/EmptyState";
import LoggedOutGate from "@/components/LoggedOutGate";
import Medallion from "@/components/Medallion";
import TitleBand from "@/components/TitleBand";
import { Fonts, Shadows, Spacing } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { formatRelativeTime } from "@/lib/messages/time";
import { useUnreadMessages } from "@/lib/messages/UnreadMessagesProvider";
import { supabase } from "@/lib/supabase/client";

type ConversationRow = {
  id: string;
  listing_id: string;
  owner_id: string;
  renter_id: string;
  last_message_at: string;
  last_message_preview: string | null;
  listings: { title: string } | null;
};

type Profile = { id: string; full_name: string | null; avatar_url: string | null };

/**
 * Messages inbox (M22) — port of apps/web/src/app/messages/page.tsx: one
 * unified list of the caller's conversations (as owner AND as renter),
 * ordered by `last_message_at desc`, each with the other party's avatar,
 * name, relative time, preview, and listing title ("You · …" when the
 * viewer owns the listing).
 *
 * Per-row unread counts come from the shared UnreadMessagesProvider
 * (`my_conversation_unread_counts()`, the same function backing the tab
 * badge). Concept B §B.7: rounded-28 row shells, with the unread count as a
 * Medallion overlapping the avatar's corner instead of an inline pill.
 * Live: refetches whenever a realtime message event arrives, and on focus.
 */
export default function MessagesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { user, loading: authLoading } = useAuth();
  const { unreadByConversation, messageEvent, refresh } = useUnreadMessages();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [profileById, setProfileById] = useState<Map<string, Profile>>(new Map());

  const fetchData = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from("conversations")
      .select("id, listing_id, owner_id, renter_id, last_message_at, last_message_preview, listings(title)")
      .or(`owner_id.eq.${user.id},renter_id.eq.${user.id}`)
      .order("last_message_at", { ascending: false });
    if (error) console.error(error);

    const rows = (data ?? []) as unknown as ConversationRow[];
    setConversations(rows);

    const otherIds = [...new Set(rows.map((c) => (c.owner_id === user.id ? c.renter_id : c.owner_id)))];
    const { data: profiles } =
      otherIds.length > 0
        ? await supabase.from("public_profiles").select("id, full_name, avatar_url").in("id", otherIds)
        : { data: [] as Profile[] };
    setProfileById(new Map((profiles ?? []).map((p) => [p.id, p])));
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      if (!user) {
        setLoading(false);
        return;
      }
      let active = true;
      Promise.all([fetchData(), refresh()]).finally(() => {
        if (active) setLoading(false);
      });
      return () => {
        active = false;
      };
    }, [user, fetchData, refresh]),
  );

  // Realtime: a new message anywhere re-orders the inbox and updates previews.
  useEffect(() => {
    if (messageEvent > 0) fetchData();
  }, [messageEvent, fetchData]);

  async function handleRefresh() {
    setRefreshing(true);
    await Promise.all([fetchData(), refresh()]);
    setRefreshing(false);
  }

  if (authLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!user) {
    return <LoggedOutGate message="Log in to message tool owners and renters." icon="message-text-outline" />;
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList
        data={loading ? [] : conversations}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
        contentContainerStyle={[styles.listContent, { paddingTop: insets.top + Spacing.md }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.md }} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <TitleBand title="Messages" />
          </View>
        }
        renderItem={({ item }) => {
          const isOwnerView = item.owner_id === user.id;
          const other = profileById.get(isOwnerView ? item.renter_id : item.owner_id);
          const displayName = other?.full_name || "A RentalTool user";
          const unread = unreadByConversation.get(item.id) ?? 0;
          const listingTitle = item.listings?.title ?? "Listing";

          return (
            <Pressable
              onPress={() => router.push({ pathname: "/conversation/[id]", params: { id: item.id } })}
              accessibilityRole="button"
              accessibilityLabel={`Conversation with ${displayName} about ${listingTitle}${
                unread > 0 ? `, ${unread} unread message${unread === 1 ? "" : "s"}` : ""
              }`}
            >
              {({ pressed }) => (
                <Card style={[styles.row, pressed && Shadows.raised]}>
                  <View>
                    <Avatar url={other?.avatar_url} name={displayName} size={48} />
                    {unread > 0 && (
                      <Medallion size={22} ring={2} position={{ top: -6, right: -6 }} style={{ paddingHorizontal: 4 }}>
                        <Text style={{ color: colors.primaryForeground, fontSize: 11, fontFamily: Fonts.display }}>
                          {unread > 99 ? "99+" : unread}
                        </Text>
                      </Medallion>
                    )}
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={styles.nameRow}>
                      <Text
                        numberOfLines={1}
                        style={{ color: colors.foreground, fontSize: 15, fontWeight: unread > 0 ? "700" : "500", flex: 1 }}
                      >
                        {displayName}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 12 }}>{formatRelativeTime(item.last_message_at)}</Text>
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{ color: unread > 0 ? colors.foreground : colors.muted, fontSize: 14 }}
                    >
                      {item.last_message_preview ?? "No messages yet"}
                    </Text>
                    <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
                      {isOwnerView && <Text style={{ color: colors.foreground, fontWeight: "500" }}>You · </Text>}
                      {listingTitle}
                    </Text>
                  </View>
                </Card>
              )}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: Spacing.xxl }} color={colors.primary} />
          ) : (
            <EmptyState
              icon="message-text-outline"
              title="No messages yet"
              description="Message a listing owner from any listing page to start a conversation."
            />
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  listContent: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  header: { marginBottom: Spacing.lg },
  row: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
  nameRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
});
