import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Card from "@/components/Card";
import ImagePlaceholder from "@/components/ImagePlaceholder";
import type { ListingCardData } from "@/components/ListingCard";
import { Fonts, Radius, Spacing } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { confirmDestructive } from "@/lib/confirm";
import { categoryLabel, formatPrice } from "@/lib/listings/categories";
import { deleteListing } from "@/lib/listings/actions";

/**
 * Row on the My listings tab — port of apps/web/src/components/listings/
 * MyListingCard.tsx: cover (or duotone placeholder), details, Edit + Delete.
 * Delete keeps web's confirm step and exact copy ("Delete this listing?
 * This cannot be undone.") via `confirmDestructive` (Alert.alert on native).
 */
export default function MyListingCard({
  listing,
  onOpen,
  onEdit,
  onDeleted,
}: {
  listing: ListingCardData;
  onOpen: () => void;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const colors = useThemeColors();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    const confirmed = await confirmDestructive({
      title: "Delete this listing?",
      message: "This cannot be undone.",
      confirmText: "Delete",
      cancelText: "Cancel",
    });
    if (!confirmed) return;

    setDeleting(true);
    setError(null);
    const result = await deleteListing(listing.id);
    setDeleting(false);
    if (result.status === "error") {
      setError(result.message);
      return;
    }
    onDeleted();
  }

  return (
    <Card style={styles.card}>
      <Pressable style={styles.top} onPress={onOpen} accessibilityRole="link" accessibilityLabel={`View ${listing.title}`}>
        {listing.coverUrl ? (
          <Image source={{ uri: listing.coverUrl }} style={styles.thumb} />
        ) : (
          <ImagePlaceholder category={listing.category} iconSize={32} style={styles.thumb} />
        )}
        <View style={styles.body}>
          <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>
            {listing.title}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{categoryLabel(listing.category)}</Text>
          <Text style={{ color: colors.foreground, fontSize: 15, fontFamily: Fonts.display }}>
            {formatPrice(listing.price_amount, listing.price_unit)}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>
            {listing.location}
          </Text>
        </View>
      </Pressable>

      {error && <Text style={{ color: colors.error, fontSize: 12 }}>{error}</Text>}

      <View style={[styles.actions, { borderTopColor: colors.border }]}>
        <Pressable onPress={onEdit} accessibilityRole="button" hitSlop={8} style={styles.action}>
          <MaterialCommunityIcons name="pencil-outline" size={16} color={colors.accent} />
          <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "600" }}>Edit</Text>
        </Pressable>
        <Pressable
          onPress={deleting ? undefined : handleDelete}
          accessibilityRole="button"
          accessibilityState={{ disabled: deleting, busy: deleting }}
          hitSlop={8}
          style={[styles.action, { opacity: deleting ? 0.5 : 1 }]}
        >
          <MaterialCommunityIcons name="trash-can-outline" size={16} color={colors.error} />
          <Text style={{ color: colors.error, fontSize: 14, fontWeight: "600" }}>{deleting ? "Deleting…" : "Delete"}</Text>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.md },
  top: { flexDirection: "row", gap: Spacing.md },
  thumb: { width: 80, height: 80, borderRadius: Radius.thumb },
  body: { flex: 1, justifyContent: "center", gap: 2 },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: Spacing.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.md,
  },
  action: { flexDirection: "row", alignItems: "center", gap: 4 },
});
