import { StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Fonts, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * RentalTool wordmark — port of web Header.tsx's logo: a wrench in a
 * `bg-primary/10 ring-2 ring-background` disc + "RentalTool" in Space
 * Grotesk bold, tight tracking, accent (navy) color.
 */
export default function Wordmark({ size = 18 }: { size?: number }) {
  const colors = useThemeColors();
  const disc = size * 1.8;
  return (
    <View style={styles.row} accessible accessibilityRole="header" accessibilityLabel="RentalTool">
      <View
        style={[
          styles.disc,
          {
            width: disc,
            height: disc,
            borderRadius: disc / 2,
            backgroundColor: withAlpha(colors.primary, 0.1),
            borderColor: colors.background,
          },
        ]}
      >
        <MaterialCommunityIcons name="wrench" size={size} color={colors.primary} />
      </View>
      <Text style={{ fontFamily: Fonts.display, fontSize: size + 4, letterSpacing: -0.5, color: colors.accent }}>
        RentalTool
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  disc: { borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
