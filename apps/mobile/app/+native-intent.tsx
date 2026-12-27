import { completeOAuthRedirect, isOAuthCallbackUrl } from "@/lib/auth/googleSignIn";

/**
 * Expo Router system-link hook (https://docs.expo.dev/router/advanced/native-intent/).
 *
 * On Android, the Google sign-in redirect (`rentaltool://auth/callback#…`)
 * returns to the app as a real OS deep link. expo-web-browser's
 * `openAuthSessionAsync` consumes it (see src/lib/auth/googleSignIn.ts), but
 * Expo Router would ALSO try to navigate to `/auth/callback` and push an
 * extra screen over the login modal. Returning `null` for a link that
 * arrives while the app is running tells the router to stay put.
 *
 * If the app was cold-started by the redirect (Android reclaimed the
 * process while the Custom Tab was open, so the original promise is gone),
 * finish the session from the URL here and land on the Browse tab. Both
 * paths call the same idempotent `completeOAuthRedirect`, so a single-use
 * `code` is never exchanged twice.
 */
export async function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try {
    if (isOAuthCallbackUrl(path)) {
      if (initial) {
        await completeOAuthRedirect(path);
        return "/browse";
      }
      void completeOAuthRedirect(path);
      return null;
    }
    return path;
  } catch (err) {
    console.error("redirectSystemPath failed", err);
    return initial ? "/browse" : null;
  }
}
