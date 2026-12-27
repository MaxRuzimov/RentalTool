import { StyleSheet, Text, View } from "react-native";
import { useThemeColors } from "@/hooks/use-theme-colors";

/** "or" separator between the email/password form and "Continue with Google". */
export default function OrDivider() {
  const colors = useThemeColors();
  return (
    <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.line, { backgroundColor: colors.border }]} />
      <Text style={{ color: colors.muted, fontSize: 12 }}>or</Text>
      <View style={[styles.line, { backgroundColor: colors.border }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
});
