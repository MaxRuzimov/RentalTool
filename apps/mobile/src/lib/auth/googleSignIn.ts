import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import { supabase } from "@/lib/supabase/client";

/**
 * Native "Continue with Google" via Supabase Auth OAuth — the mobile
 * counterpart of apps/web/src/components/GoogleSignInButton.tsx +
 * apps/web/src/app/auth/callback/route.ts (M21), adapted for a native app:
 *
 * 1. `signInWithOAuth({ skipBrowserRedirect: true })` returns Supabase's
 *    Google authorize URL instead of trying a web-style `window.location`
 *    redirect (there is no window on native).
 * 2. `WebBrowser.openAuthSessionAsync` opens it in an in-app auth session
 *    (ASWebAuthenticationSession on iOS, a Custom Tab on Android). Google
 *    redirects to Supabase's own `/auth/v1/callback` (the SAME redirect URI
 *    registered for web in M21), and Supabase then redirects to our app's
 *    custom-scheme URI, `rentaltool://auth/callback`, which closes the
 *    session and hands us the final URL.
 * 3. That URL carries either `#access_token=…&refresh_token=…` (implicit
 *    flow — what this app's Supabase client uses, since it sets no
 *    `flowType` and supabase-js defaults to implicit) or `?code=…` (PKCE).
 *    Both are handled: `setSession()` for tokens, `exchangeCodeForSession()`
 *    for a code. The existing AuthProvider's `onAuthStateChange` listener
 *    then picks up the new session exactly as it does for email/password —
 *    nothing in AuthProvider changes.
 *
 * The client's `flowType` is deliberately left at its default so this
 * change can't affect the existing email/password or signup-confirmation
 * flows; switching to PKCE later needs no change here.
 */

// Required by expo-web-browser: on web, this completes the popup's auth
// session when the popup lands back on the app's redirect URL. A no-op on
// iOS/Android. Must run at module scope.
WebBrowser.maybeCompleteAuthSession();

export const OAUTH_CALLBACK_PATH = "auth/callback";

export function googleRedirectUri(): string {
  // `rentaltool://auth/callback` in dev-client / standalone builds;
  // `exp://<host>/--/auth/callback` in Expo Go; the app origin on web.
  return AuthSession.makeRedirectUri({ scheme: "rentaltool", path: OAUTH_CALLBACK_PATH });
}

export type GoogleSignInResult = { status: "success" } | { status: "cancelled" } | { status: "error"; message: string };

const GENERIC_ERROR = "Something went wrong. Please try again.";

function parseParams(url: string): URLSearchParams {
  const params = new URLSearchParams();
  const queryStart = url.indexOf("?");
  const hashStart = url.indexOf("#");
  if (queryStart !== -1) {
    const query = url.slice(queryStart + 1, hashStart > queryStart ? hashStart : undefined);
    new URLSearchParams(query).forEach((v, k) => params.set(k, v));
  }
  if (hashStart !== -1) {
    new URLSearchParams(url.slice(hashStart + 1)).forEach((v, k) => params.set(k, v));
  }
  return params;
}

export function isOAuthCallbackUrl(url: string): boolean {
  return url.includes(OAUTH_CALLBACK_PATH);
}

// A redirect URL can reach us twice on Android — once via
// openAuthSessionAsync's promise and once via the OS deep link that
// app/+native-intent.tsx intercepts. Codes are single-use, so both callers
// share one in-flight completion per URL.
const inFlight = new Map<string, Promise<GoogleSignInResult>>();

/**
 * Turns an OAuth redirect URL into a Supabase session. Idempotent per URL.
 * Never throws.
 */
export function completeOAuthRedirect(url: string): Promise<GoogleSignInResult> {
  const existing = inFlight.get(url);
  if (existing) return existing;

  const run = (async (): Promise<GoogleSignInResult> => {
    try {
      const params = parseParams(url);

      const errorCode = params.get("error");
      if (errorCode) {
        // e.g. `access_denied` when the user backs out of Google's consent screen.
        console.error("OAuth redirect returned an error", errorCode, params.get("error_description"));
        return errorCode === "access_denied" ? { status: "cancelled" } : { status: "error", message: GENERIC_ERROR };
      }

      const code = params.get("code");
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          console.error("exchangeCodeForSession failed", error);
          return { status: "error", message: GENERIC_ERROR };
        }
        return { status: "success" };
      }

      const accessToken = params.get("access_token");
      const refreshToken = params.get("refresh_token");
      if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (error) {
          console.error("setSession failed", error);
          return { status: "error", message: GENERIC_ERROR };
        }
        return { status: "success" };
      }

      console.error("OAuth redirect had neither a code nor tokens");
      return { status: "error", message: GENERIC_ERROR };
    } catch (err) {
      console.error("completeOAuthRedirect threw", err);
      return { status: "error", message: GENERIC_ERROR };
    }
  })();

  inFlight.set(url, run);
  return run;
}

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  try {
    const redirectTo = googleRedirectUri();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });

    if (error || !data?.url) {
      console.error("signInWithOAuth failed", error);
      return { status: "error", message: GENERIC_ERROR };
    }

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

    if (result.type === "success") {
      return completeOAuthRedirect(result.url);
    }
    if (result.type === "cancel" || result.type === "dismiss") {
      return { status: "cancelled" };
    }
    return { status: "error", message: GENERIC_ERROR };
  } catch (err) {
    console.error("signInWithGoogle threw", err);
    return { status: "error", message: GENERIC_ERROR };
  }
}
