import { StyleSheet, Text, View } from "react-native";
import Avatar from "@/components/Avatar";
import Card from "@/components/Card";
import StarRating from "@/components/StarRating";
import { Spacing, Type } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { TARGET_MARKET_TIME_ZONE } from "@/lib/bookings/pricing";

const MONTH_DAY_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: TARGET_MARKET_TIME_ZONE,
});

export type ReviewListItem = {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  reviewerName: string | null;
};

function displayName(fullName: string | null): string {
  if (!fullName) return "A renter";
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  const first = parts[0];
  const lastInitial = parts[parts.length - 1][0];
  return `${first} ${lastInitial}.`;
}

/** Port of apps/web/src/components/reviews/ReviewsList.tsx (spec §5.3/§6.2). */
export default function ReviewsList({ reviews }: { reviews: ReviewListItem[] }) {
  const colors = useThemeColors();

  return (
    <View style={{ gap: Spacing.md }}>
      <Text accessibilityRole="header" style={[Type.h2, { color: colors.foreground }]}>
        {reviews.length > 0 ? `Reviews (${reviews.length})` : "Reviews"}
      </Text>

      {reviews.length === 0 ? (
        <Text style={{ color: colors.muted, fontSize: 14 }}>
          No reviews yet — be the first to rent this and leave one.
        </Text>
      ) : (
        <View style={{ gap: Spacing.md }}>
          {reviews.map((review) => (
            <Card key={review.id}>
              <View style={styles.rowHeader}>
                <Avatar url={null} name={review.reviewerName ?? "A"} size={32} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "500" }}>
                    {displayName(review.reviewerName)}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {MONTH_DAY_YEAR.format(new Date(review.createdAt))}
                  </Text>
                </View>
                <StarRating rating={review.rating} size="sm" />
              </View>
              {review.comment && (
                <Text style={{ color: colors.foreground, fontSize: 14, marginTop: Spacing.sm, lineHeight: 20 }}>
                  {review.comment}
                </Text>
              )}
            </Card>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rowHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
});
