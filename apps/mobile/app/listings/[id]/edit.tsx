import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import EmptyState from "@/components/EmptyState";
import ListingForm, { type ListingFormInitialImage } from "@/components/ListingForm";
import LoggedOutGate from "@/components/LoggedOutGate";
import PrimaryButton from "@/components/PrimaryButton";
import { Spacing } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import type { ListingFieldsInput } from "@/lib/listings/actions";
import { useAuth } from "@/lib/auth/AuthProvider";
import { signImageUrls } from "@/lib/listings/storage";
import { supabase } from "@/lib/supabase/client";

type LoadState =
  | { status: "loading" }
  | { status: "forbidden" }
  | { status: "ready"; initial: ListingFieldsInput; images: ListingFormInitialImage[] };

/**
 * "Edit listing" (M22) — mobile counterpart of web's /listings/[id]/edit:
 * loads the listing + its photos (with ids, so removals/reordering sync
 * correctly) and hands off to ListingForm. Non-owners get the same
 * permission message web's action returns (RLS would reject the update
 * regardless).
 */
export default function EditListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const { user } = useAuth();
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    if (!user) return;
    let active = true;
    (async () => {
      const { data: listing } = await supabase
        .from("listings")
        .select("id, owner_id, title, description, category, price_amount, price_unit, location")
        .eq("id", id)
        .maybeSingle();

      if (!listing || listing.owner_id !== user.id) {
        if (active) setState({ status: "forbidden" });
        return;
      }

      const { data: images } = await supabase
        .from("listing_images")
        .select("id, storage_path")
        .eq("listing_id", id)
        .order("position", { ascending: true });
      const urlByPath = await signImageUrls((images ?? []).map((img) => img.storage_path));

      if (!active) return;
      setState({
        status: "ready",
        initial: {
          title: listing.title,
          description: listing.description,
          category: listing.category,
          price_amount: String(listing.price_amount),
          price_unit: listing.price_unit,
          location: listing.location,
        },
        images: (images ?? []).flatMap((img) => {
          const url = urlByPath.get(img.storage_path);
          return url ? [{ id: img.id, url }] : [];
        }),
      });
    })();
    return () => {
      active = false;
    };
  }, [id, user]);

  if (!user) {
    return <LoggedOutGate message="Log in to edit your listing." icon="toolbox-outline" />;
  }

  if (state.status === "loading") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (state.status === "forbidden") {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: Spacing.lg, backgroundColor: colors.background }}>
        <EmptyState icon="lock-outline" title="You do not have permission to edit this listing.">
          <PrimaryButton title="Go back" variant="outline" onPress={() => router.back()} />
        </EmptyState>
      </View>
    );
  }

  return <ListingForm mode="edit" listingId={id} initial={state.initial} initialImages={state.images} />;
}
