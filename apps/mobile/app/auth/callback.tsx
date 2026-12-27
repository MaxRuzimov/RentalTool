import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { completeOAuthRedirect } from "@/lib/auth/googleSignIn";

/**
 * Landing route for the Google OAuth redirect (`/auth/callback`). On native
 * it's normally never shown — +native-intent.tsx intercepts the deep link
 * and the login screen's auth-session promise completes sign-in. It exists
 * for (a) the react-native-web smoke-test target, where the OAuth popup
 * loads the app at this path and `WebBrowser.maybeCompleteAuthSession()`
 * (run at module scope by the googleSignIn import below) hands the URL back
 * to the opener and closes the popup; and (b) a defensive fallback so a
 * stray redirect never shows an "Unmatched route" screen: it completes the
 * session from the current URL (idempotent) and moves on to Browse.
 */
export default function OAuthCallbackScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const url = Linking.useLinkingURL();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (url) await completeOAuthRedirect(url);
      if (!cancelled) router.replace("/browse");
    })();
    return () => {
      cancelled = true;
    };
  }, [url, router]);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}
