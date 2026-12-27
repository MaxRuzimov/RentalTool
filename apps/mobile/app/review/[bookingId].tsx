import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import Card from "@/components/Card";
import FormField from "@/components/FormField";
import MeshBackground from "@/components/MeshBackground";
import PrimaryButton from "@/components/PrimaryButton";
import StarRating from "@/components/StarRating";
import { Spacing, Type } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { createReview } from "@/lib/reviews/actions";

const MAX_COMMENT_LENGTH = 500;

/**
 * Leave-a-review modal (spec §5.4.2) — presented as a modal screen, pushed
 * from the "Leave a review" button on a bookings/mine row, rather than
 * web's inline row-expand (see spec §5.4.2's justification). Same content
 * as apps/web/src/components/reviews/ReviewForm.tsx: interactive
 * StarRating with no default selection, optional comment capped at 500
 * chars with a live counter, Submit/Cancel pair.
 */
export default function ReviewModal() {
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const router = useRouter();
  const colors = useThemeColors();

  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (rating < 1) {
      setError("Please choose a star rating.");
      return;
    }

    setSubmitting(true);
    setError(null);

    const result = await createReview(bookingId, rating, comment);
    setSubmitting(false);

    if (result.status === "error") {
      setError(result.message);
      return;
    }

    router.back();
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <MeshBackground />
      <Card variant="glass" style={styles.container}>
        <Text accessibilityRole="header" style={[Type.h1, { color: colors.foreground }]}>
          Rate this rental
        </Text>

        <StarRating rating={rating} interactive onChange={setRating} size="md" />

        <FormField
          multiline
          numberOfLines={4}
          maxLength={MAX_COMMENT_LENGTH}
          showCount
          value={comment}
          onChangeText={setComment}
          accessibilityLabel="Comment"
          placeholder="Optional — share how the rental went (max 500 characters)."
        />

        {error && <Text style={{ color: colors.error, fontSize: 14 }}>{error}</Text>}

        <View style={styles.actions}>
          <PrimaryButton
            title={submitting ? "Submitting…" : "Submit review"}
            onPress={handleSubmit}
            disabled={submitting || rating < 1}
            loading={submitting}
          />
          <PrimaryButton title="Cancel" variant="outline" onPress={() => router.back()} disabled={submitting} />
        </View>
      </Card>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { margin: Spacing.lg, padding: Spacing.xl, gap: Spacing.lg },
  actions: { gap: Spacing.md },
});
