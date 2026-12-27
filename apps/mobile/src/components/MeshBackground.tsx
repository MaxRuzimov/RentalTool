import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * Concept B §B.2's gradient-mesh color block — RN port of web's
 * `bg-gradient-to-br from-primary/15 via-surface-muted to-accent/10` plus
 * its two blurred corner glows (`bg-primary/20 blur-3xl` top-left,
 * `bg-accent/20 blur-3xl` bottom-right).
 *
 * RN has no `filter: blur()` on iOS, and a gradient-filled circle always
 * leaves a visible hard arc somewhere on its edge. So each "glow" is
 * instead a full-bleed linear gradient fading from its corner's color to
 * fully transparent by ~55% of the diagonal — edge-free by construction,
 * and it reads as the same soft corner bloom over the base wash.
 *
 * Fills its parent absolutely; render it as the first child of a
 * container with `overflow: "hidden"` (and rounded corners, if any).
 */
export default function MeshBackground({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useThemeColors();

  return (
    <View style={[StyleSheet.absoluteFill, styles.clip, { pointerEvents: "none" }, style]}>
      <LinearGradient
        colors={[withAlpha(colors.primary, 0.15), colors.surfaceMuted, withAlpha(colors.accent, 0.1)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[withAlpha(colors.primary, 0.16), withAlpha(colors.primary, 0)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.55, y: 0.55 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[withAlpha(colors.accent, 0.16), withAlpha(colors.accent, 0)]}
        start={{ x: 1, y: 1 }}
        end={{ x: 0.45, y: 0.45 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
});
