import type { ReactNode } from "react";
import { useRouter } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Card from "@/components/Card";
import MeshBackground from "@/components/MeshBackground";
import Wordmark from "@/components/Wordmark";
import { Spacing, Type } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * Shared frame for Login/Signup — Concept B §B.7 "Auth": a glass card
 * sitting on the full-bleed gradient mesh (where the mesh reads most
 * "hero-like", since auth screens are otherwise content-sparse), title in
 * Space Grotesk, web's RentalTool wordmark above it. Replaces the native
 * modal header so the mesh can run edge to edge; the Cancel control keeps
 * the previous header's behavior (`router.back()`).
 */
export default function AuthShell({ title, children, footer }: { title: string; children: ReactNode; footer: ReactNode }) {
  const router = useRouter();
  const colors = useThemeColors();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MeshBackground />
      <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/browse"))}
            hitSlop={10}
            accessibilityRole="button"
          >
            <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "500" }}>Cancel</Text>
          </Pressable>
        </View>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Wordmark />
            <Card variant="glass" style={styles.card}>
              <Text accessibilityRole="header" style={[Type.h1, { color: colors.foreground }]}>
                {title}
              </Text>
              {children}
            </Card>
            <View style={styles.footer}>{footer}</View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md, flexDirection: "row" },
  scroll: { flexGrow: 1, justifyContent: "center", padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.lg },
  card: { padding: Spacing.xl, gap: Spacing.lg, width: "100%", maxWidth: 440, alignSelf: "center" },
  footer: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap" },
});
