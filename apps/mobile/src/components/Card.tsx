import type { ReactNode } from "react";
import { StyleSheet, View, useColorScheme, type StyleProp, type ViewStyle } from "react-native";
import { Radius, Shadows, Spacing, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * Concept B "Signal" card shell (site-wide-redesign-concepts.md §B.5/§B.6) —
 * web's `rounded-[1.75rem] bg-surface shadow-[0_1px_3px…,0_8px_24px…]`:
 * a large 28px radius, a soft two-layer shadow, and NO border in light mode.
 *
 * - `solid` (default): opaque `surface` — list rows, form sections.
 * - `glass`: translucent `surface` (web's `bg-surface/80 backdrop-blur-md`)
 *   for cards sitting on a gradient-mesh background. RN has no backdrop
 *   blur without an extra native module, so this is the tint half of
 *   "glass" only — over a soft gradient the visual read is nearly
 *   identical, and it avoids a dependency purely for decoration.
 * - `muted`: web's `bg-surface-muted/60` (EmptyState's shell).
 *
 * Dark mode adds a hairline `border` (web's `dark:border dark:border-line`
 * on the same shells): a black-on-near-black shadow is invisible there, so
 * without it cards lose their edge entirely.
 *
 * `overflow` is deliberately left `visible` so a Medallion can break out of
 * the card's edge (§B.3) — clip inner media (photos) with their own radius.
 */
export default function Card({
  children,
  variant = "solid",
  padded = true,
  style,
}: {
  children: ReactNode;
  variant?: "solid" | "glass" | "muted";
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();
  const isDark = useColorScheme() === "dark";

  const backgroundColor =
    variant === "glass"
      ? withAlpha(colors.surface, 0.82)
      : variant === "muted"
        ? withAlpha(colors.surfaceMuted, isDark ? 1 : 0.6)
        : colors.surface;

  return (
    <View
      style={[
        styles.card,
        Shadows.card,
        { backgroundColor },
        isDark && { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
        padded && styles.padded,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.shell,
  },
  padded: {
    padding: Spacing.lg,
  },
});
