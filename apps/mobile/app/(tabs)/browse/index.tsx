import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Card from "@/components/Card";
import EmptyState from "@/components/EmptyState";
import FormField from "@/components/FormField";
import ListingCard, { type ListingCardData } from "@/components/ListingCard";
import PrimaryButton from "@/components/PrimaryButton";
import SelectField from "@/components/SelectField";
import TitleBand from "@/components/TitleBand";
import { useAuth } from "@/lib/auth/AuthProvider";
import { supabase } from "@/lib/supabase/client";
import { signImageUrls } from "@/lib/listings/storage";
import { LISTING_CATEGORIES, PRICE_UNITS, type ListingCategory, type PriceUnit } from "@/lib/listings/categories";
import { Radius, Spacing, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

// No "load more"/infinite scroll for M8, same cap as web (spec §5.2, M4 §12).
const INDEX_LIMIT = 60;

type Filters = {
  category: ListingCategory | undefined;
  location: string;
  priceMin: string;
  priceMax: string;
  priceUnit: PriceUnit;
};

const EMPTY_FILTERS: Filters = { category: undefined, location: "", priceMin: "", priceMax: "", priceUnit: "day" };

function parseValidPrice(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

/**
 * Browse (spec §5.2) — same query/filter semantics as before (port of web's
 * /listings), restyled per Concept B §B.7: gradient-mesh title band, a
 * glass filter panel, and full-width rounded-28 cards with the price
 * medallion breaking the photo's bottom-right edge.
 */
export default function BrowseScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const colors = useThemeColors();

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<Filters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<Filters>(EMPTY_FILTERS);

  const [listings, setListings] = useState<ListingCardData[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const hasActiveFilter =
    appliedFilters.category !== undefined ||
    Boolean(appliedFilters.location.trim()) ||
    parseValidPrice(appliedFilters.priceMin) !== undefined ||
    parseValidPrice(appliedFilters.priceMax) !== undefined;

  const fetchListings = useCallback(async (filters: Filters) => {
    let min = parseValidPrice(filters.priceMin);
    let max = parseValidPrice(filters.priceMax);
    if (min !== undefined && max !== undefined && min > max) {
      [min, max] = [max, min];
    }
    const trimmedLocation = filters.location.trim();

    let query = supabase
      .from("listings")
      .select("id, title, category, price_amount, price_unit, location")
      .eq("status", "published");

    if (filters.category) {
      query = query.eq("category", filters.category);
    }
    if (trimmedLocation) {
      query = query.ilike("location", `%${trimmedLocation}%`);
    }
    if (min !== undefined || max !== undefined) {
      query = query.eq("price_unit", filters.priceUnit);
      if (min !== undefined) query = query.gte("price_amount", min);
      if (max !== undefined) query = query.lte("price_amount", max);
    }

    const { data, error } = await query.order("created_at", { ascending: false }).limit(INDEX_LIMIT);

    if (error) {
      console.error(error);
      setListings([]);
      return;
    }

    const rows = data ?? [];
    const listingIds = rows.map((l) => l.id);
    const { data: covers } =
      listingIds.length > 0
        ? await supabase
            .from("listing_images")
            .select("listing_id, storage_path")
            .in("listing_id", listingIds)
            .eq("position", 0)
        : { data: [] as { listing_id: string; storage_path: string }[] };

    const urlByPath = await signImageUrls((covers ?? []).map((c) => c.storage_path));
    const coverByListingId = new Map((covers ?? []).map((c) => [c.listing_id, urlByPath.get(c.storage_path) ?? null]));

    setListings(rows.map((l) => ({ ...l, coverUrl: coverByListingId.get(l.id) ?? null })));
  }, []);

  useEffect(() => {
    fetchListings(appliedFilters);
  }, [appliedFilters, fetchListings]);

  async function handleRefresh() {
    setRefreshing(true);
    await fetchListings(appliedFilters);
    setRefreshing(false);
  }

  function applyFilters() {
    setAppliedFilters(draftFilters);
    setFiltersOpen(false);
  }

  function clearFilters() {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList
        data={listings ?? []}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
        contentContainerStyle={[styles.listContent, { paddingTop: insets.top + Spacing.md }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.xl }} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <TitleBand
              title="Browse listings"
              right={
                <Pressable
                  onPress={() => setFiltersOpen((v) => !v)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: filtersOpen }}
                  accessibilityLabel={filtersOpen ? "Hide filters" : "Show filters"}
                  style={[
                    styles.filterToggle,
                    {
                      backgroundColor: hasActiveFilter || filtersOpen ? colors.primary : withAlpha(colors.surface, 0.8),
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="tune-variant"
                    size={20}
                    color={hasActiveFilter || filtersOpen ? colors.primaryForeground : colors.foreground}
                  />
                </Pressable>
              }
            />

            {filtersOpen && (
              <Card variant="glass" style={styles.filterPanel}>
                <SelectField
                  label="Category"
                  value={draftFilters.category}
                  options={LISTING_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
                  placeholder="All categories"
                  onChange={(value) => setDraftFilters((f) => ({ ...f, category: value as ListingCategory | undefined }))}
                />

                <FormField
                  label="Location"
                  value={draftFilters.location}
                  onChangeText={(v) => setDraftFilters((f) => ({ ...f, location: v }))}
                  placeholder="e.g. Etobicoke"
                />

                <View style={styles.priceRow}>
                  <View style={{ flex: 1 }}>
                    <FormField
                      label="Min price"
                      value={draftFilters.priceMin}
                      onChangeText={(v) => setDraftFilters((f) => ({ ...f, priceMin: v }))}
                      placeholder="Min $"
                      keyboardType="decimal-pad"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <FormField
                      label="Max price"
                      value={draftFilters.priceMax}
                      onChangeText={(v) => setDraftFilters((f) => ({ ...f, priceMax: v }))}
                      placeholder="Max $"
                      keyboardType="decimal-pad"
                    />
                  </View>
                </View>

                <SelectField
                  label="Per"
                  value={draftFilters.priceUnit}
                  options={PRICE_UNITS.map((u) => ({ value: u.value, label: u.label }))}
                  placeholder="day"
                  allowEmpty={false}
                  onChange={(value) => setDraftFilters((f) => ({ ...f, priceUnit: (value as PriceUnit) ?? "day" }))}
                />

                <PrimaryButton title="Apply filters" onPress={applyFilters} />
                {hasActiveFilter && <PrimaryButton title="Clear filters" variant="outline" onPress={clearFilters} />}
              </Card>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <ListingCard
            listing={item}
            onPress={() => router.push({ pathname: "/browse/[id]", params: { id: item.id } })}
          />
        )}
        ListEmptyComponent={
          listings === null ? (
            <ActivityIndicator style={{ marginTop: Spacing.xxl }} color={colors.primary} />
          ) : hasActiveFilter ? (
            <EmptyState icon="magnify" title="No tools match your filters." description="Try adjusting your search.">
              <PrimaryButton title="Clear filters" variant="outline" onPress={clearFilters} />
            </EmptyState>
          ) : (
            <EmptyState icon="tools" title="No listings yet.">
              {!user && <PrimaryButton title="Sign up" onPress={() => router.push("/signup")} />}
            </EmptyState>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  listContent: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  header: { gap: Spacing.lg, marginBottom: Spacing.xl },
  filterToggle: {
    width: 44,
    height: 44,
    borderRadius: Radius.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  filterPanel: { gap: Spacing.md, padding: Spacing.lg + 4 },
  priceRow: { flexDirection: "row", gap: Spacing.md },
});
