import { useState } from "react";
import { Text, View } from "react-native";
import AntDesign from "@expo/vector-icons/AntDesign";
import PrimaryButton from "@/components/PrimaryButton";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { signInWithGoogle } from "@/lib/auth/googleSignIn";

/**
 * "Continue with Google" — shared by Login and Signup, additive to (never
 * replacing) the email/password forms, same copy as web's
 * GoogleSignInButton (works for both signing in and creating an account).
 * Concept B outline-pill kit, matching web's styling of the same button.
 *
 * `onSuccess` runs once the Supabase session is set — the caller dismisses
 * the auth modal the same way its own email/password success path does.
 * A user cancelling the Google sheet is not an error, so no message shows.
 */
export default function GoogleSignInButton({ onSuccess }: { onSuccess: () => void }) {
  const colors = useThemeColors();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePress() {
    setError(null);
    setLoading(true);
    const result = await signInWithGoogle();
    setLoading(false);

    if (result.status === "success") {
      onSuccess();
    } else if (result.status === "error") {
      setError(result.message);
    }
  }

  return (
    <View style={{ gap: 4 }}>
      <PrimaryButton
        variant="outline"
        title={loading ? "Opening Google…" : "Continue with Google"}
        onPress={handlePress}
        disabled={loading}
        icon={<AntDesign name="google" size={16} color={colors.foreground} />}
      />
      {error && <Text style={{ color: colors.error, fontSize: 14 }}>{error}</Text>}
    </View>
  );
}
