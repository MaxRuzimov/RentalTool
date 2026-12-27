import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { categoryIcon } from "@/lib/listings/categoryIcons";

/**
 * No-photo placeholder — Concept B "Signal" §B.4, port of apps/web/src/
 * components/listings/ImagePlaceholder.tsx: a full diagonal navy -> orange
 * duotone wash (`from-accent/90 via-accent/40 to-primary/80`) with the
 * listing's category icon centered in flat white — an art-directed "no art"
 * tile, not a gray empty box. Decorative only (hidden from screen readers);
 * the listing title is always rendered as text alongside it.
 */
export default function ImagePlaceholder({
  category,
  iconSize = 48,
  style,
}: {
  category?: string | null;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();

  return (
    <View
      style={[styles.container, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <LinearGradient
        colors={[withAlpha(colors.accent, 0.9), withAlpha(colors.accent, 0.4), withAlpha(colors.primary, 0.8)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <MaterialCommunityIcons name={categoryIcon(category)} size={iconSize} color="rgba(255,255,255,0.9)" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
});
