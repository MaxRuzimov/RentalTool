import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import EmptyState from "@/components/EmptyState";
import type { ListingCardData } from "@/components/ListingCard";
import LoggedOutGate from "@/components/LoggedOutGate";
import MyListingCard from "@/components/MyListingCard";
import PrimaryButton from "@/components/PrimaryButton";
import TitleBand from "@/components/TitleBand";
import { Radius, Spacing, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { takeFlash, type Flash } from "@/lib/flash";
import { signImageUrls } from "@/lib/listings/storage";
import { supabase } from "@/lib/supabase/client";

/**
 * My listings (M22) — port of apps/web/src/app/listings/mine/page.tsx: every
 * listing the user owns (any status), newest first, each with Edit/Delete,
 * plus the "+ New listing" entry point that lets mobile users list tools.
 *
 * Shows a one-shot banner after returning from the create/edit form
 * (web's equivalent lands on the listing page with `?photoError=1`).
 */
export default function MyListingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { user, loading: authLoading } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [listings, setListings] = useState<ListingCardData[]>([]);
  const [flash, setFlashState] = useState<Flash | null>(null);

  const fetchData = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from("listings")
      .select("id, title, category, price_amount, price_unit, location")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false });
    if (error) console.error(error);

    const rows = data ?? [];
    const ids = rows.map((l) => l.id);
    const { data: covers } =
      ids.length > 0
        ? await supabase.from("listing_images").select("listing_id, storage_path").in("listing_id", ids).eq("position", 0)
        : { data: [] as { listing_id: string; storage_path: string }[] };
    const urlByPath = await signImageUrls((covers ?? []).map((c) => c.storage_path));
    const coverById = new Map((covers ?? []).map((c) => [c.listing_id, urlByPath.get(c.storage_path) ?? null]));
    setListings(rows.map((l) => ({ ...l, coverUrl: coverById.get(l.id) ?? null })));
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      const pending = takeFlash();
      if (pending) setFlashState(pending);
      if (!user) {
        setLoading(false);
        return;
      }
      let active = true;
      fetchData().finally(() => {
        if (active) setLoading(false);
      });
      return () => {
        active = false;
      };
    }, [user, fetchData]),
  );

  async function handleRefresh() {
    setRefreshing(true);
    await fetchData();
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
    return <LoggedOutGate message="Log in to list your tools and manage your listings." icon="toolbox-outline" />;
  }

  const newListing = () => router.push("/listings/new");

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList
        data={loading ? [] : listings}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
        contentContainerStyle={[styles.listContent, { paddingTop: insets.top + Spacing.md }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.md }} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <TitleBand
              title="My listings"
              right={
                <PrimaryButton
                  size="sm"
                  title="New listing"
                  onPress={newListing}
                  icon={<MaterialCommunityIcons name="plus" size={16} color={colors.primaryForeground} />}
                />
              }
            />
            {flash && (
              <LinearGradient
                colors={
                  flash.photosFailed
                    ? [withAlpha(colors.error, 0.12), withAlpha(colors.error, 0)]
                    : [withAlpha(colors.success, 0.14), withAlpha(colors.success, 0)]
                }
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.banner}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    accessibilityRole="alert"
                    style={{ color: flash.photosFailed ? colors.error : colors.successForeground, fontSize: 14 }}
                  >
                    Your listing is live.
                    {flash.photosFailed ? " Some photos failed to upload — you can add them from the edit screen." : ""}
                  </Text>
                  <Text
                    accessibilityRole="link"
                    style={{ color: colors.accent, fontSize: 14, fontWeight: "600" }}
                    onPress={() => router.push({ pathname: "/browse/[id]", params: { id: flash.listingId } })}
                  >
                    View listing
                  </Text>
                </View>
                <Pressable onPress={() => setFlashState(null)} hitSlop={10} accessibilityLabel="Dismiss">
                  <Text style={{ color: colors.muted, fontWeight: "600", fontSize: 18 }}>×</Text>
                </Pressable>
              </LinearGradient>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <MyListingCard
            listing={item}
            onOpen={() => router.push({ pathname: "/browse/[id]", params: { id: item.id } })}
            onEdit={() => router.push({ pathname: "/listings/[id]/edit", params: { id: item.id } })}
            onDeleted={() => setListings((prev) => prev.filter((l) => l.id !== item.id))}
          />
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: Spacing.xxl }} color={colors.primary} />
          ) : (
            <EmptyState icon="wrench-outline" title={"You haven't listed any tools yet."}>
              <PrimaryButton title="New listing" onPress={newListing} />
            </EmptyState>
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
  header: { gap: Spacing.md, marginBottom: Spacing.lg },
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.sm,
    borderRadius: Radius.inner,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
});
