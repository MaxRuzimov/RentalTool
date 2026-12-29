import { useState } from "react";
import { useRouter } from "expo-router";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import Card from "@/components/Card";
import FormField from "@/components/FormField";
import MeshBackground from "@/components/MeshBackground";
import PrimaryButton from "@/components/PrimaryButton";
import { Spacing, Type } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { deleteAccount } from "@/lib/account/actions";
import { supabase } from "@/lib/supabase/client";

const CONFIRM_WORD = "DELETE";

/**
 * Delete-account confirmation modal (docs/design/account-deletion-spec.md,
 * "Mobile UI") — pushed from the "Delete account" button on the Profile tab.
 * Deliberately a dedicated screen rather than `Alert.alert`: this is a
 * one-way, irreversible action, so it gets the same plain-language summary
 * and "type DELETE to confirm" gate as web's `/profile/delete`
 * (DeleteAccountForm.tsx) — the submit button only enables once the typed
 * text matches `CONFIRM_WORD` exactly.
 *
 * On success: `deleteAccount` has already deleted/anonymized everything
 * server-side, so this signs the local session out and replaces the stack
 * with the logged-out-reachable tab root — same destination
 * `handleLogOut` in `(tabs)/profile/index.tsx` already uses.
 */
export default function DeleteAccountScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  const [confirmText, setConfirmText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = confirmText === CONFIRM_WORD && !submitting;

  async function handleSubmit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);

    const result = await deleteAccount();

    if (result.status === "error") {
      setSubmitting(false);
      setError(result.message);
      return;
    }

    await supabase.auth.signOut();
    router.replace("/(tabs)/browse");
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <MeshBackground />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Card variant="glass" style={styles.card}>
          <Text accessibilityRole="header" style={[Type.h1, { color: colors.foreground }]}>
            Delete account
          </Text>

          <View style={{ gap: Spacing.sm }}>
            <Text style={[styles.body, { color: colors.foreground }]}>Deleting your account will:</Text>
            <View style={{ gap: 4 }}>
              <BulletItem text="Remove your name, photo, phone number, and city from your profile." />
              <BulletItem text="Delete every tool you've listed." />
              <BulletItem text="Sign you out, immediately and permanently — you won't be able to log back in." />
            </View>
            <Text style={[styles.body, { color: colors.foreground }]}>
              Past bookings, payments, and reviews are kept on file for legal and tax reasons, but will
              no longer show your name to anyone.
            </Text>
            <View style={[styles.noteBox, { backgroundColor: colors.dangerBg }]}>
              <Text style={[styles.body, { color: colors.error }]}>
                If you have any active or unpaid bookings (as a renter or as an owner), you&apos;ll need to
                resolve them first — let the rental finish, or cancel it — before you can delete your
                account.
              </Text>
            </View>
            <Text style={[styles.body, { color: colors.foreground, fontWeight: "600" }]}>
              This cannot be undone.
            </Text>
          </View>

          <FormField
            label={`Type ${CONFIRM_WORD} to confirm`}
            value={confirmText}
            onChangeText={setConfirmText}
            placeholder={CONFIRM_WORD}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
          />

          {error && <Text style={{ color: colors.error, fontSize: 14 }}>{error}</Text>}

          <View style={styles.actions}>
            <PrimaryButton
              title={submitting ? "Deleting…" : "Permanently delete my account"}
              variant="dangerOutline"
              onPress={handleSubmit}
              disabled={!canSubmit}
              loading={submitting}
            />
            <PrimaryButton
              title="Cancel"
              variant="outline"
              onPress={() => router.back()}
              disabled={submitting}
            />
          </View>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function BulletItem({ text }: { text: string }) {
  const colors = useThemeColors();
  return (
    <View style={styles.bulletRow}>
      <Text style={[styles.bulletDot, { color: colors.muted }]}>{"\u2022"}</Text>
      <Text style={[styles.body, { color: colors.foreground, flex: 1 }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: "center", padding: Spacing.lg },
  card: { gap: Spacing.lg, padding: Spacing.xl },
  body: { fontSize: 14, lineHeight: 20 },
  bulletRow: { flexDirection: "row", gap: Spacing.sm },
  bulletDot: { fontSize: 14, lineHeight: 20 },
  noteBox: { borderRadius: 16, padding: Spacing.md },
  actions: { gap: Spacing.md },
});
