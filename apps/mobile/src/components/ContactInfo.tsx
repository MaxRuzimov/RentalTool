import { StyleSheet, Text } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Radius, Spacing, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * Port of apps/web/src/components/bookings/ContactInfo.tsx (spec §5.4/§11),
 * including web's "You're approved!" callout (booking-approval-followup-
 * spec.md §B). Concept B §B.7: a soft `from-success/10 to-transparent`
 * gradient band, not a flat pastel block.
 *
 * Audit fixes batch 1, item 12: mirrors web's `isPaid` fix — a `succeeded`/
 * `transferred` payments row means this booking was already paid online, so
 * "arrange payment directly" would otherwise contradict that and confuse
 * both parties. Defaults to false for hourly listings (no checkout flow
 * this phase) and any caller that hasn't looked up payment status.
 */
export default function ContactInfo({
  fullName,
  phone,
  isPaid = false,
}: {
  fullName: string | null;
  phone: string | null;
  isPaid?: boolean;
}) {
  const colors = useThemeColors();
  const name = fullName || "the other party";

  return (
    <LinearGradient
      colors={[withAlpha(colors.success, 0.12), withAlpha(colors.success, 0)]}
      start={{ x: 0, y: 0.5 }}
      end={{ x: 1, y: 0.5 }}
      style={styles.band}
    >
      <Text style={{ color: colors.successForeground, fontSize: 14, fontWeight: "600" }}>You&apos;re approved!</Text>
      {phone ? (
        <Text style={{ color: colors.successForeground, fontSize: 14 }}>
          Contact: {name}, {phone}
        </Text>
      ) : (
        <Text style={{ color: colors.successForeground, fontSize: 14 }}>
          No phone number on file — contact via {name}&apos;s profile.
        </Text>
      )}
      <Text style={{ color: colors.successForeground, fontSize: 12 }}>
        {isPaid ? "Arrange pickup." : "Arrange pickup and payment directly."}
      </Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  band: {
    borderRadius: Radius.inner,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: 2,
  },
});
