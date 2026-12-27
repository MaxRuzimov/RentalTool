import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Card from "@/components/Card";
import ImagePlaceholder from "@/components/ImagePlaceholder";
import Medallion from "@/components/Medallion";
import { Fonts, Radius, Shadows, Spacing } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { categoryLabel, formatPrice } from "@/lib/listings/categories";

export type ListingCardData = {
  id: string;
  title: string;
  category: string;
  price_amount: number;
  price_unit: string;
  location: string;
  coverUrl: string | null;
};

/**
 * Browse card — port of apps/web/src/components/listings/ListingCard.tsx
 * (Concept B §B.3/§B.7): a rounded-28 shell with a 4:3 photo (or the
 * duotone category placeholder) and the circular price Medallion breaking
 * out of the photo's bottom-right edge into the text area below.
 *
 * The medallion is decorative (hidden from screen readers, like web's
 * `aria-hidden` one); the whole card's accessibilityLabel carries the price
 * so it's still announced — the same fix code-review required on web.
 * Pressed state mirrors web's hover lift (scale 1.015 + raised shadow).
 */
export default function ListingCard({ listing, onPress }: { listing: ListingCardData; onPress: () => void }) {
  const colors = useThemeColors();
  const [amount, unit] = formatPrice(listing.price_amount, listing.price_unit).split(" / ");
  // price_amount has no upper bound — keep long values inside the 56px circle.
  const amountIsLong = amount.length > 6;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${listing.title}, ${formatPrice(listing.price_amount, listing.price_unit)}, ${listing.location}, ${categoryLabel(listing.category)}`}
      style={({ pressed }) => [{ transform: [{ scale: pressed ? 1.015 : 1 }] }]}
    >
      {({ pressed }) => (
        <Card padded={false} style={pressed ? Shadows.raised : undefined}>
          <View style={styles.mediaWrap}>
            {listing.coverUrl ? (
              <Image source={{ uri: listing.coverUrl }} style={styles.media} />
            ) : (
              <ImagePlaceholder category={listing.category} style={styles.media} />
            )}
            <Medallion position={{ bottom: -16, right: 16 }} style={pressed ? styles.medallionPressed : undefined}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.amount, { color: colors.primaryForeground, fontSize: amountIsLong ? 10 : 12 }]}
              >
                {amount}
              </Text>
              <Text numberOfLines={1} style={[styles.unit, { color: colors.primaryForeground }]}>
                /{unit}
              </Text>
            </Medallion>
          </View>

          <View style={styles.body}>
            <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={1}>
              {listing.title}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>
              {listing.location}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12, opacity: 0.8 }}>{categoryLabel(listing.category)}</Text>
          </View>
        </Card>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Not clipped, so the medallion can overflow; zIndex keeps it above the body.
  mediaWrap: { zIndex: 1 },
  media: {
    width: "100%",
    aspectRatio: 4 / 3,
    borderTopLeftRadius: Radius.shell,
    borderTopRightRadius: Radius.shell,
  },
  medallionPressed: { transform: [{ rotate: "6deg" }, { scale: 1.1 }] },
  amount: { fontFamily: Fonts.display, maxWidth: 46, textAlign: "center" },
  unit: { fontSize: 9, fontWeight: "500", marginTop: 1 },
  body: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    paddingRight: 88,
    gap: 3,
  },
  title: { fontSize: 15, fontWeight: "600" },
});
