import { redirect } from "next/navigation";
import { type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * OAuth callback for "Continue with Google" (`GoogleSignInButton`).
 *
 * This is a sibling of `/auth/confirm/route.ts`, not a replacement for it —
 * email-confirmation (OTP `token_hash`/`type`, verified with `verifyOtp()`)
 * and OAuth (an authorization `code`, verified with
 * `exchangeCodeForSession()`) are two different Supabase Auth flows that
 * each need their own callback handler, per Supabase's documented
 * `@supabase/ssr` PKCE pattern for both.
 *
 * Flow: `GoogleSignInButton` calls `signInWithOAuth({ provider: "google",
 * options: { redirectTo: ".../auth/callback" } })`, which sends the browser
 * to Google, which redirects to Supabase's own `/auth/v1/callback`, which
 * finally redirects the browser *here* with a `?code=...` query param.
 * `exchangeCodeForSession()` trades that code for a session and — via
 * `createClient()`'s `setAll` (see `lib/supabase/server.ts`) — writes it as
 * httpOnly cookies, which is what actually makes the user appear logged in
 * on the page they land on next.
 *
 * On success, redirects to `/profile` — same post-auth destination as
 * `/auth/confirm`'s default `next` and `SignupPage`'s own
 * `data.session`-present branch, so a Google-authenticated user lands
 * somewhere consistent with both existing auth entry points. (Unlike
 * `/login`'s email/password form, there's no `redirectTo` query param to
 * honor here — the OAuth round-trip to Google and back doesn't thread one
 * through, so this intentionally doesn't attempt it.)
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      redirect("/profile");
    }
    console.error("OAuth callback exchangeCodeForSession failed", error);
  }

  // Missing `code`, or the exchange failed (e.g. the user cancelled on
  // Google's consent screen, or the code was already used/expired) — send
  // them back to login with an explanatory banner rather than a dead-end
  // error page.
  redirect("/login?error=oauth");
}
