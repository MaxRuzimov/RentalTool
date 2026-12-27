import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Shadows } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * Concept B "Signal"'s signature shape (site-wide-redesign-concepts.md §B.3):
 * a hard circular badge that visually BREAKS OUT of its parent's edge.
 * Absolutely positioned — callers pass negative offsets (e.g.
 * `{ bottom: -16, right: 16 }`) so it straddles a photo's bottom edge or an
 * avatar's corner. The thick ring in the page's own `background` color
 * (web's `ring-4 ring-background`) is what makes it read as "cut out" of
 * whatever it overlaps.
 *
 * Used for: the price on browse cards, the average rating on listing
 * detail, and unread-message counts (tab icon + inbox avatars).
 *
 * The parent must not clip (`overflow: "visible"`, RN's default) and should
 * render before any sibling that would otherwise paint over the overflow.
 */
export default function Medallion({
  children,
  size = 56,
  variant = "primary",
  ring = 4,
  ringColor,
  position,
  accessibilityLabel,
  style,
}: {
  children: ReactNode;
  size?: number;
  variant?: "primary" | "surface";
  ring?: number;
  /** Defaults to the theme background; pass e.g. the tab bar's color when overlapping something else. */
  ringColor?: string;
  position: Pick<ViewStyle, "top" | "right" | "bottom" | "left">;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();

  return (
    <View
      accessible={Boolean(accessibilityLabel)}
      accessibilityLabel={accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? "yes" : "no-hide-descendants"}
      accessibilityElementsHidden={!accessibilityLabel}
      style={[
        styles.base,
        { pointerEvents: "none" },
        Shadows.medallion,
        {
          minWidth: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: ring,
          borderColor: ringColor ?? colors.background,
          backgroundColor: variant === "primary" ? colors.primary : colors.surface,
        },
        position,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
});
