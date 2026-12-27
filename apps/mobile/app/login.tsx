import { useState } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import AuthShell from "@/components/AuthShell";
import FormField from "@/components/FormField";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import OrDivider from "@/components/OrDivider";
import PrimaryButton from "@/components/PrimaryButton";
import { Spacing } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { supabase } from "@/lib/supabase/client";

/**
 * Direct field-for-field port of M2 §3 / spec §5.1 — same fields, same
 * client-side validation, same error-copy mapping. On success, dismisses
 * per §2.4/§3.2 (`router.back()`, falling back to the Browse tab if there's
 * no back target — e.g. the app cold-started directly into a logged-out
 * gate).
 *
 * M22: Concept B auth shell (glass card on the gradient mesh) and an
 * additive "Continue with Google" button (M21 parity). The email/password
 * submit logic below is unchanged.
 */
export default function LoginScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function dismiss() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/browse");
    }
  }

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);

    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    setSubmitting(false);

    if (signInError) {
      console.error(signInError);
      if (signInError.message.toLowerCase().includes("invalid login credentials")) {
        setError("Invalid email or password.");
      } else {
        setError("Something went wrong. Please try again.");
      }
      return;
    }

    dismiss();
  }

  return (
    <AuthShell
      title="Log in"
      footer={
        <>
          <Text style={{ color: colors.muted, fontSize: 14 }}>Don&apos;t have an account? </Text>
          <Text
            accessibilityRole="link"
            style={{ color: colors.primary, fontSize: 14, fontWeight: "600" }}
            onPress={() => router.replace("/signup")}
          >
            Sign up
          </Text>
        </>
      }
    >
      <View style={styles.form}>
        <FormField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
        />

        <FormField
          label="Password"
          labelRight={<Text style={{ color: colors.muted, fontSize: 12 }}>Forgot password? (coming soon)</Text>}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
        />

        {error && (
          <Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 14 }}>
            {error}
          </Text>
        )}

        <PrimaryButton
          title={submitting ? "Logging in…" : "Log in"}
          onPress={handleSubmit}
          disabled={submitting}
          loading={submitting}
        />
      </View>

      <OrDivider />
      <GoogleSignInButton onSuccess={dismiss} />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.lg },
});
