import { useCallback, useState } from "react";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Avatar from "@/components/Avatar";
import Card from "@/components/Card";
import EmptyState from "@/components/EmptyState";
import ImagePlaceholder from "@/components/ImagePlaceholder";
import Medallion from "@/components/Medallion";
import PrimaryButton from "@/components/PrimaryButton";
import RequestToRentPanel from "@/components/RequestToRentPanel";
import ReviewsList, { type ReviewListItem } from "@/components/ReviewsList";
import StarRating from "@/components/StarRating";
import { useAuth } from "@/lib/auth/AuthProvider";
import { supabase } from "@/lib/supabase/client";
import { signImageUrls } from "@/lib/listings/storage";
import { categoryLabel, formatPrice } from "@/lib/listings/categories";
import { startConversation } from "@/lib/messages/actions";
import { Fonts, Radius, Spacing, Type, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

type Listing = {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  category: string;
  price_amount: number;
  price_unit: string;
  location: string;
};

type Owner = { full_name: string | null; avatar_url: string | null; city: string | null };

/**
 * Listing detail (spec §5.3) — same vertical content order and data-fetch
 * shape as apps/web/src/app/listings/[id]/page.tsx.
 *
 * M22 additions, matching web: "Edit listing" for the owner, a "Message
 * [owner]" chat entry point for everyone else (hidden for the owner, same
 * gating as web; logged-out users are sent to log in first), and the
 * Concept B treatment — rounded-28 hero, the average rating as a
 * surface-colored Medallion breaking the hero's bottom edge, the price in a
 * soft primary gradient band, and the owner block as a glass card.
 *
 * Refetches on focus so returning from the edit screen shows the update.
 */
export default function ListingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const colors = useThemeColors();

  const [loading, setLoading] = useState(true);
  const [listing, setListing] = useState<Listing | null>(null);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [owner, setOwner] = useState<Owner | null>(null);
  const [reviews, setReviews] = useState<ReviewListItem[]>([]);
  const [messaging, setMessaging] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    const { data: listingRow } = await supabase
      .from("listings")
      .select("id, owner_id, title, description, category, price_amount, price_unit, location")
      .eq("id", id)
      .maybeSingle();

    if (!listingRow) {
      setListing(null);
      return;
    }
    setListing(listingRow);

    const { data: images } = await supabase
      .from("listing_images")
      .select("storage_path")
      .eq("listing_id", id)
      .order("position", { ascending: true });

    const urlByPath = await signImageUrls((images ?? []).map((img) => img.storage_path));
    setPhotoUrls(
      (images ?? []).map((img) => urlByPath.get(img.storage_path)).filter((url): url is string => Boolean(url)),
    );

    const { data: ownerRow } = await supabase
      .from("public_profiles")
      .select("full_name, avatar_url, city")
      .eq("id", listingRow.owner_id)
      .maybeSingle();
    setOwner(ownerRow ?? null);

    const { data: reviewRows } = await supabase
      .from("reviews")
      .select("id, rating, comment, created_at, renter_id")
      .eq("listing_id", id)
      .order("created_at", { ascending: false });

    const reviewerIds = [...new Set((reviewRows ?? []).map((r) => r.renter_id))];
    const { data: reviewers } =
      reviewerIds.length > 0
        ? await supabase.from("public_profiles").select("id, full_name").in("id", reviewerIds)
        : { data: [] as { id: string; full_name: string | null }[] };
    const nameByReviewerId = new Map((reviewers ?? []).map((r) => [r.id, r.full_name]));

    setReviews(
      (reviewRows ?? []).map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.created_at,
        reviewerName: nameByReviewerId.get(r.renter_id) ?? null,
      })),
    );
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      fetchAll().finally(() => {
        if (active) setLoading(false);
      });
      return () => {
        active = false;
      };
    }, [fetchAll]),
  );

  async function handleMessageOwner() {
    if (!listing) return;
    if (!user) {
      router.push("/login");
      return;
    }
    setMessaging(true);
    setMessageError(null);
    const result = await startConversation(listing.id);
    setMessaging(false);
    if (result.status === "error") {
      setMessageError(result.message);
      return;
    }
    router.push({ pathname: "/conversation/[id]", params: { id: result.conversationId } });
  }

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!listing) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background, padding: Spacing.lg }]}>
        <EmptyState icon="image-off-outline" title="Listing not found." description="It may have been removed by its owner.">
          <PrimaryButton title="Browse listings" onPress={() => router.replace("/browse")} />
        </EmptyState>
      </View>
    );
  }

  const isOwner = user?.id === listing.owner_id;
  const reviewCount = reviews.length;
  const averageRating = reviewCount > 0 ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount : 0;
  const ownerName = owner?.full_name || null;

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: listing.title }} />

      <View style={styles.heroWrap}>
        {photoUrls.length > 0 ? (
          <Image source={{ uri: photoUrls[0] }} style={styles.hero} accessibilityIgnoresInvertColors />
        ) : (
          <ImagePlaceholder category={listing.category} iconSize={64} style={styles.hero} />
        )}
        {reviewCount > 0 && (
          <Medallion
            variant="surface"
            position={{ bottom: -20, left: 24 }}
            accessibilityLabel={`Rated ${averageRating.toFixed(1)} out of 5 from ${reviewCount} review${reviewCount === 1 ? "" : "s"}`}
          >
            <Text style={{ fontFamily: Fonts.display, fontSize: 15, color: colors.foreground, lineHeight: 17 }}>
              {averageRating.toFixed(1)}
            </Text>
            <View style={{ transform: [{ scale: 0.5 }], marginTop: -4, marginBottom: -6 }}>
              <StarRating rating={averageRating} size="sm" />
            </View>
          </Medallion>
        )}
      </View>

      {photoUrls.length > 1 && (
        <ScrollView horizontal style={styles.thumbStrip} showsHorizontalScrollIndicator={false}>
          {photoUrls.slice(1).map((url) => (
            <Image key={url} source={{ uri: url }} style={styles.thumb} />
          ))}
        </ScrollView>
      )}

      <View style={[styles.titleRow, { marginTop: reviewCount > 0 ? Spacing.xxl : Spacing.xl }]}>
        <Text accessibilityRole="header" style={[Type.h1, { color: colors.foreground, flex: 1 }]}>
          {listing.title}
        </Text>
        {isOwner && (
          <Pressable
            accessibilityRole="link"
            hitSlop={8}
            onPress={() => router.push({ pathname: "/listings/[id]/edit", params: { id: listing.id } })}
            style={styles.editLink}
          >
            <MaterialCommunityIcons name="pencil-outline" size={16} color={colors.accent} />
            <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "600" }}>Edit listing</Text>
          </Pressable>
        )}
      </View>

      <Text style={{ color: colors.muted, fontSize: 14, marginTop: 4 }}>
        {categoryLabel(listing.category)} · {listing.location}
      </Text>
      {reviewCount === 0 && <Text style={{ color: colors.muted, fontSize: 14, marginTop: 2 }}>No reviews yet</Text>}

      <LinearGradient
        colors={[withAlpha(colors.primary, 0.1), withAlpha(colors.primary, 0)]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.priceBand}
      >
        <Text style={[Type.price, { color: colors.foreground }]}>{formatPrice(listing.price_amount, listing.price_unit)}</Text>
      </LinearGradient>

      <Text accessibilityRole="header" style={[Type.h3, { color: colors.foreground, marginTop: Spacing.xl }]}>
        Description
      </Text>
      <Text style={[styles.description, { color: colors.foreground }]}>{listing.description}</Text>

      <Card variant="glass" style={styles.ownerCard}>
        <Text accessibilityRole="header" style={[Type.h3, { color: colors.foreground }]}>
          Owner
        </Text>
        <View style={styles.ownerRow}>
          <Avatar url={owner?.avatar_url} name={ownerName ?? "A"} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "500" }}>
              {ownerName || "A tool owner on RentalTool"}
            </Text>
            {owner?.city ? <Text style={{ color: colors.muted, fontSize: 12 }}>{owner.city}</Text> : null}
          </View>
        </View>
        {/* M20 parity (chat-spec §3.1): never shown to the listing's own owner. */}
        {!isOwner && (
          <>
            <PrimaryButton
              variant="outline"
              title={messaging ? "Opening chat…" : `Message ${ownerName || "the owner"}`}
              onPress={handleMessageOwner}
              disabled={messaging}
              icon={<MaterialCommunityIcons name="message-outline" size={16} color={colors.foreground} />}
            />
            {messageError && <Text style={{ color: colors.error, fontSize: 14 }}>{messageError}</Text>}
          </>
        )}
      </Card>

      <View style={styles.section}>
        {isOwner ? (
          <Text style={{ color: colors.muted, fontSize: 14 }}>
            This is your listing.{" "}
            <Text
              accessibilityRole="link"
              style={{ color: colors.accent, fontWeight: "600" }}
              onPress={() => router.push("/bookings/owner-requests")}
            >
              View requests
            </Text>
          </Text>
        ) : (
          <RequestToRentPanel
            listingId={listing.id}
            priceAmount={listing.price_amount}
            priceUnit={listing.price_unit}
            loggedIn={Boolean(user)}
          />
        )}
      </View>

      <View style={[styles.section, styles.reviewsSection, { borderColor: colors.borderStrong }]}>
        <ReviewsList reviews={reviews} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  heroWrap: { zIndex: 1 },
  hero: { width: "100%", aspectRatio: 16 / 9, borderRadius: Radius.shell },
  thumbStrip: { marginTop: Spacing.sm },
  thumb: { width: 80, height: 80, borderRadius: Radius.thumb, marginRight: Spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.md },
  editLink: { flexDirection: "row", alignItems: "center", gap: 4, paddingTop: 8 },
  priceBand: {
    marginTop: Spacing.lg,
    borderRadius: Radius.inner,
    paddingHorizontal: Spacing.lg + 4,
    paddingVertical: Spacing.lg,
  },
  description: { fontSize: 14, marginTop: Spacing.sm, lineHeight: 21 },
  ownerCard: { marginTop: Spacing.xl, gap: Spacing.md, padding: Spacing.lg + 4 },
  ownerRow: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
  section: { marginTop: Spacing.xl, gap: Spacing.md },
  reviewsSection: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.xl, marginTop: Spacing.xxl },
});
