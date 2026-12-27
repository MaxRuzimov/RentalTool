import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Card from "@/components/Card";
import MeshBackground from "@/components/MeshBackground";
import PrimaryButton from "@/components/PrimaryButton";
import { Spacing, Type } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import type { CategoryIconName } from "@/lib/listings/categoryIcons";

/**
 * Whole-tab logged-out gate (spec §3.1) — used by Bookings, Messages,
 * My listings, and Profile. Keeping every tab always tappable (rather than
 * hiding them when logged out) lets a curious logged-out visitor discover
 * the feature and be routed straight into signing up. Concept B: a glass
 * card on the gradient mesh, same as the auth screens it leads to.
 */
export default function LoggedOutGate({
  message,
  title = "Log in to continue",
  icon = "account-circle-outline",
}: {
  message: string;
  title?: string;
  icon?: CategoryIconName;
}) {
  const router = useRouter();
  const colors = useThemeColors();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <MeshBackground />
      <Card variant="glass" style={styles.card}>
        <MaterialCommunityIcons name={icon} size={36} color={colors.primary} />
        <Text accessibilityRole="header" style={[Type.h2, { color: colors.foreground, textAlign: "center" }]}>
          {title}
        </Text>
        <Text style={[styles.message, { color: colors.muted }]}>{message}</Text>
        <View style={styles.actions}>
          <PrimaryButton title="Log in" onPress={() => router.push("/login")} />
          <PrimaryButton title="Sign up" variant="outline" onPress={() => router.push("/signup")} />
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.xl,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    alignItems: "center",
    gap: Spacing.md,
    padding: Spacing.xl,
  },
  message: {
    fontSize: 15,
    textAlign: "center",
  },
  actions: {
    alignSelf: "stretch",
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
});
