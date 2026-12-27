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
 * Direct field-for-field port of M2 §2 / spec §5.1. Same
 * signUp()-returns-no-session-when-confirmations-are-enabled handling as
 * web (spec's local dev instance has confirmations disabled, so this
 * branch is mostly exercised against a hosted project).
 *
 * M22: Concept B auth shell and an additive "Continue with Google" button
 * (M21 parity — the same button creates an account for a new Google user).
 * The email/password signup logic below is unchanged.
 */
export default function SignupScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationPending, setConfirmationPending] = useState(false);

  const passwordsMismatch = confirmTouched && confirmPassword.length > 0 && confirmPassword !== password;

  function dismiss() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/browse");
    }
  }

  async function handleSubmit() {
    setError(null);

    const trimmedFullName = fullName.trim();
    if (!trimmedFullName) {
      setError("Please enter your full name.");
      return;
    }
    if (password !== confirmPassword) {
      setConfirmTouched(true);
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: trimmedFullName } },
    });
    setSubmitting(false);

    if (signUpError) {
      console.error(signUpError);
      const message = signUpError.message.toLowerCase();
      if (message.includes("already registered") || message.includes("already exists")) {
        setError("An account with this email already exists. Try logging in instead.");
      } else if (message.includes("password")) {
        setError("Password must be at least 6 characters.");
      } else {
        setError("Something went wrong. Please try again.");
      }
      return;
    }

    if (data.session) {
      dismiss();
      return;
    }

    setConfirmationPending(true);
  }

  return (
    <AuthShell
      title="Sign up"
      footer={
        <>
          <Text style={{ color: colors.muted, fontSize: 14 }}>Already have an account? </Text>
          <Text
            accessibilityRole="link"
            style={{ color: colors.primary, fontSize: 14, fontWeight: "600" }}
            onPress={() => router.replace("/login")}
          >
            Log in
          </Text>
        </>
      }
    >
      {confirmationPending ? (
        <Text accessibilityRole="alert" style={{ color: colors.success, fontSize: 14 }}>
          Account created! Check your email to confirm your account, then log in.
        </Text>
      ) : (
        <>
          <View style={styles.form}>
            <FormField
              label="Full name"
              value={fullName}
              onChangeText={setFullName}
              placeholder="Your full name"
              autoComplete="name"
              textContentType="name"
            />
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
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              helperText="At least 6 characters."
              autoComplete="new-password"
              textContentType="newPassword"
            />
            <FormField
              label="Confirm password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              onBlur={() => setConfirmTouched(true)}
              secureTextEntry
              helperText={passwordsMismatch ? "Passwords do not match." : undefined}
              helperIsError
              autoComplete="new-password"
              textContentType="newPassword"
            />

            {error && (
              <Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 14 }}>
                {error}
              </Text>
            )}

            <PrimaryButton
              title={submitting ? "Signing up…" : "Sign up"}
              onPress={handleSubmit}
              disabled={submitting}
              loading={submitting}
            />
          </View>

          <OrDivider />
          <GoogleSignInButton onSuccess={dismiss} />
        </>
      )}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.lg },
});
