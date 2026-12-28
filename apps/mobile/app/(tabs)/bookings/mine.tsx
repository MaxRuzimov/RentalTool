import { useCallback, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import BookingRow from "@/components/BookingRow";
import BookingsSegmentedNav from "@/components/BookingsSegmentedNav";
import CancelBookingButton from "@/components/CancelBookingButton";
import ContactInfo from "@/components/ContactInfo";
import EmptyState from "@/components/EmptyState";
import LoggedOutGate from "@/components/LoggedOutGate";
import PrimaryButton from "@/components/PrimaryButton";
import ReviewRowSlot, { type ExistingReview } from "@/components/ReviewRowSlot";
import TitleBand from "@/components/TitleBand";
import { useAuth } from "@/lib/auth/AuthProvider";
import { supabase } from "@/lib/supabase/client";
import { signImageUrls } from "@/lib/listings/storage";
import { todayISODate } from "@/lib/bookings/pricing";
import { Radius, Spacing, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

type BookingRowData = {
  id: string;
  listing_id: string;
  start_date: string;
  end_date: string;
  status: string;
  listings: { title: string; category: string; price_amount: number; price_unit: string } | null;
};

/**
 * My bookings / renter view (spec §5.4) — port of
 * apps/web/src/app/bookings/mine/page.tsx. Concept B (M22): gradient-mesh
 * title band, card-shell rows, approved-contact callout as a soft gradient
 * band, and the "Request sent" banner as a matching gradient band.
 */
export default function MyBookingsScreen() {
  const router = useRouter();
  const { requestSent } = useLocalSearchParams<{ requestSent?: string }>();
  const { user, loading: authLoading } = useAuth();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bookings, setBookings] = useState<BookingRowData[]>([]);
  const [coverByListingId, setCoverByListingId] = useState<Map<string, string | null>>(new Map());
  const [contactByBookingId, setContactByBookingId] = useState<
    Map<string, { full_name: string | null; phone: string | null }>
  >(new Map());
  const [reviewByBookingId, setReviewByBookingId] = useState<Map<string, ExistingReview>>(new Map());
  const [paidByBookingId, setPaidByBookingId] = useState<Map<string, boolean>>(new Map());
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const fetchData = useCallback(async () => {
    if (!user) return;

    const { data: bookingsData } = await supabase
      .from("bookings")
      .select("id, listing_id, start_date, end_date, status, listings(title, category, price_amount, price_unit)")
      .eq("renter_id", user.id)
      .order("created_at", { ascending: false });

    const rows = (bookingsData ?? []) as unknown as BookingRowData[];
    setBookings(rows);

    const listingIds = rows.map((b) => b.listing_id);
    const { data: covers } =
      listingIds.length > 0
        ? await supabase.from("listing_images").select("listing_id, storage_path").in("listing_id", listingIds).eq("position", 0)
        : { data: [] as { listing_id: string; storage_path: string }[] };
    const urlByPath = await signImageUrls((covers ?? []).map((c) => c.storage_path));
    setCoverByListingId(new Map((covers ?? []).map((c) => [c.listing_id, urlByPath.get(c.storage_path) ?? null])));

    const approvedIds = rows.filter((b) => b.status === "approved").map((b) => b.id);
    const contactMap = new Map<string, { full_name: string | null; phone: string | null }>();
    await Promise.all(
      approvedIds.map(async (id) => {
        const { data } = await supabase.rpc("booking_contact", { booking_id: id });
        const row = data?.[0];
        if (row) contactMap.set(id, row);
      }),
    );
    setContactByBookingId(contactMap);

    const { data: reviewRows } = await supabase.from("reviews").select("booking_id, rating, comment").eq("renter_id", user.id);
    setReviewByBookingId(new Map((reviewRows ?? []).map((r) => [r.booking_id, { rating: r.rating, comment: r.comment }])));

    // Audit fixes batch 1, item 12: look up payment status for each booking
    // so ContactInfo can stop saying "arrange payment directly" once a
    // booking was actually paid online (RLS already permits a participant
    // to read their own booking's payment row).
    const bookingIds = rows.map((b) => b.id);
    const { data: paymentRows } =
      bookingIds.length > 0
        ? await supabase.from("payments").select("booking_id, status").in("booking_id", bookingIds)
        : { data: [] as { booking_id: string; status: string }[] };
    setPaidByBookingId(
      new Map(
        (paymentRows ?? []).map((p) => [p.booking_id, p.status === "succeeded" || p.status === "transferred"]),
      ),
    );
  }, [user]);

  // Refetches whenever this screen (re)gains focus — covers the initial
  // mount, returning from the review modal after a successful submit (spec
  // §5.4.2), and returning from the request-to-rent flow (spec §5.3.3) —
  // not just a one-shot effect keyed on `user`.
  useFocusEffect(
    useCallback(() => {
      if (!user) {
        setLoading(false);
        return;
      }
      setLoading(true);
      fetchData().finally(() => setLoading(false));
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
    return <LoggedOutGate message="Log in to see your bookings." icon="calendar-check-outline" />;
  }

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const today = todayISODate();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList
        data={bookings}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
        contentContainerStyle={[styles.listContent, { paddingTop: insets.top + Spacing.md }]}
        ListHeaderComponent={
          <View style={styles.header}>
            <TitleBand title="My bookings">
              <BookingsSegmentedNav active="mine" />
            </TitleBand>
            {requestSent === "1" && !bannerDismissed && (
              <LinearGradient
                colors={[withAlpha(colors.success, 0.14), withAlpha(colors.success, 0)]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.banner}
              >
                <Text accessibilityRole="alert" style={{ color: colors.successForeground, fontSize: 14, flex: 1 }}>
                  Request sent! The owner will respond soon.
                </Text>
                <Pressable onPress={() => setBannerDismissed(true)} hitSlop={10} accessibilityLabel="Dismiss">
                  <Text style={{ color: colors.successForeground, fontWeight: "600", fontSize: 18 }}>×</Text>
                </Pressable>
              </LinearGradient>
            )}
          </View>
        }
        renderItem={({ item }) => {
          const listing = item.listings;
          if (!listing) return null;
          const canCancel = item.status === "pending" || item.status === "approved";
          const contact = contactByBookingId.get(item.id);
          const existingReview = reviewByBookingId.get(item.id) ?? null;
          const reviewEligible = !existingReview && item.status === "approved" && item.end_date < today;
          const showReviewSlot = Boolean(existingReview) || reviewEligible;

          return (
            <View style={styles.rowWrapper}>
              <BookingRow
                listingId={item.listing_id}
                listingTitle={listing.title}
                listingCategory={listing.category}
                coverUrl={coverByListingId.get(item.listing_id) ?? null}
                startDate={item.start_date}
                endDate={item.end_date}
                priceAmount={listing.price_amount}
                priceUnit={listing.price_unit}
                status={item.status}
                contact={
                  showReviewSlot ? (
                    <ReviewRowSlot bookingId={item.id} eligible={reviewEligible} review={existingReview} />
                  ) : item.status === "approved" ? (
                    <ContactInfo
                      fullName={contact?.full_name ?? null}
                      phone={contact?.phone ?? null}
                      isPaid={paidByBookingId.get(item.id) ?? false}
                    />
                  ) : undefined
                }
                actions={canCancel ? <CancelBookingButton bookingId={item.id} onDone={fetchData} /> : undefined}
              />
            </View>
          );
        }}
        ListEmptyComponent={
          <EmptyState icon="calendar-blank-outline" title={"You haven't requested to rent anything yet."}>
            <PrimaryButton title="Browse listings" onPress={() => router.push("/browse")} />
          </EmptyState>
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
    borderRadius: Radius.inner,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  rowWrapper: { marginBottom: Spacing.lg },
});
