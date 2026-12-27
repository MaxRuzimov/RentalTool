import type { ReactNode } from "react";
import { useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Card from "@/components/Card";
import ImagePlaceholder from "@/components/ImagePlaceholder";
import StatusBadge from "@/components/StatusBadge";
import { Radius, Spacing } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { dayCount, estimatePrice, formatDateRange, formatMoney } from "@/lib/bookings/pricing";

/**
 * One booking row, shared by /bookings/mine and /bookings/owner-requests
 * (spec §5.4/§5.4.1) — port of apps/web/src/components/bookings/
 * BookingListingRow.tsx. `topLabel` (renter name on the owner view) and the
 * `actions`/`contact` slots differ per page/section, passed in by the
 * caller. Concept B §B.7: rounded-28 card shell; no-photo listings get the
 * duotone category placeholder.
 */
export default function BookingRow({
  listingId,
  listingTitle,
  listingCategory,
  coverUrl,
  startDate,
  endDate,
  priceAmount,
  priceUnit,
  status,
  topLabel,
  actions,
  contact,
}: {
  listingId: string;
  listingTitle: string;
  listingCategory?: string | null;
  coverUrl: string | null;
  startDate: string;
  endDate: string;
  priceAmount: number;
  priceUnit: string;
  status: string;
  topLabel?: string;
  actions?: ReactNode;
  contact?: ReactNode;
}) {
  const router = useRouter();
  const colors = useThemeColors();

  const days = dayCount(startDate, endDate);
  const estimate = estimatePrice(priceAmount, priceUnit, days);

  return (
    <Card style={styles.row}>
      <Pressable
        style={styles.top}
        accessibilityRole="link"
        accessibilityLabel={`View listing ${listingTitle}`}
        onPress={() => router.push({ pathname: "/browse/[id]", params: { id: listingId } })}
      >
        {coverUrl ? (
          <Image source={{ uri: coverUrl }} style={styles.thumb} />
        ) : (
          <ImagePlaceholder category={listingCategory} iconSize={28} style={styles.thumb} />
        )}
        <View style={styles.body}>
          {topLabel ? <Text style={{ color: colors.muted, fontSize: 12 }}>{topLabel}</Text> : null}
          <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>
            {listingTitle}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{formatDateRange(startDate, endDate)}</Text>
          <Text style={{ color: colors.foreground, fontSize: 13, marginTop: 2 }}>
            {estimate.kind === "exact" &&
              `Estimated total: ${formatMoney(estimate.total)} for ${estimate.days} ${estimate.days === 1 ? "day" : "days"}`}
            {estimate.kind === "rounded_weeks" &&
              `Estimated total: ${formatMoney(estimate.total)} for ${estimate.days} ${estimate.days === 1 ? "day" : "days"} — billed as ${estimate.weeks} ${estimate.weeks === 1 ? "week" : "weeks"}`}
            {estimate.kind === "hourly_no_total" && `${formatMoney(priceAmount)} / hour`}
          </Text>
        </View>
      </Pressable>

      <View style={styles.footer}>
        <StatusBadge status={status} />
      </View>

      {contact}
      {actions}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { gap: Spacing.md },
  top: { flexDirection: "row", gap: Spacing.md },
  thumb: { width: 72, height: 72, borderRadius: Radius.thumb },
  body: { flex: 1, justifyContent: "center", gap: 2 },
  footer: { flexDirection: "row", justifyContent: "flex-start" },
});
