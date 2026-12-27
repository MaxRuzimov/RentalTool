import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Radius, Shadows, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * Segmented sub-nav shared by /bookings/mine and /bookings/owner-requests
 * (spec §2.3) — the current route renders as the active pill, the other
 * navigates via `router.replace()` so switching back and forth doesn't grow
 * the back-stack. Concept B: a pill track on a translucent surface with the
 * active segment as a solid surface pill (web's soft `bg-primary/10`
 * active-nav language, adapted to a two-option control).
 */
export default function BookingsSegmentedNav({ active }: { active: "mine" | "owner-requests" }) {
  const router = useRouter();
  const colors = useThemeColors();

  const segments = [
    { key: "mine" as const, label: "My requests", href: "/bookings/mine" as const },
    { key: "owner-requests" as const, label: "Requests to me", href: "/bookings/owner-requests" as const },
  ];

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.track, { backgroundColor: withAlpha(colors.surface, 0.7), borderColor: colors.border }]}
    >
      {segments.map((segment) => {
        const isActive = segment.key === active;
        return (
          <Pressable
            key={segment.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            onPress={isActive ? undefined : () => router.replace(segment.href)}
            style={[
              styles.segment,
              isActive && [Shadows.soft, { backgroundColor: withAlpha(colors.primary, 0.12) }],
            ]}
          >
            <Text
              style={{
                color: isActive ? colors.primary : colors.muted,
                fontSize: 14,
                fontWeight: isActive ? "700" : "500",
              }}
            >
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    borderRadius: Radius.pill,
    borderWidth: 1,
    padding: 4,
    alignSelf: "flex-start",
  },
  segment: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Radius.pill,
  },
});
