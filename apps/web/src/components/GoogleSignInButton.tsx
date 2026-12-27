"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * "Continue with Google" — Supabase Auth OAuth sign-in/sign-up, additive to
 * the existing email/password flow (`LoginForm`/`SignupPage`'s own forms are
 * untouched). Same PKCE-redirect pattern Supabase documents for
 * `@supabase/ssr`: this kicks off `signInWithOAuth`, which redirects the
 * browser to Google, Google redirects back to Supabase's own
 * `/auth/v1/callback`, and Supabase finally redirects the browser to this
 * app's own `/auth/callback` route (see that route for the
 * `exchangeCodeForSession` half of the flow, mirroring `/auth/confirm`'s
 * `verifyOtp` pattern for the email-confirmation flow).
 *
 * Shared between /login and /signup — both pages render this same button
 * with the same copy ("Continue with Google" works equally for signing in
 * an existing Google-linked account or creating a new one, which is how
 * Supabase/Google OAuth behaves regardless of which page you start from).
 */
export default function GoogleSignInButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    setLoading(true);

    // Same defensive try/catch as the email/password forms' submit
    // handlers (M14 fix): a network failure reaching Supabase can throw
    // rather than resolve with `{ error }`, which would otherwise leave the
    // button stuck "Redirecting…" forever with no feedback.
    try {
      const supabase = createClient();
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });

      if (oauthError) {
        console.error(oauthError);
        setError("Something went wrong. Please try again.");
        setLoading(false);
      }
      // On success the browser navigates away to Google immediately, so
      // there's no further local state to update here.
    } catch (err) {
      console.error("GoogleSignInButton click failed", err);
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        className="flex h-11 w-full items-center justify-center gap-3 rounded-full border border-line bg-surface/70 backdrop-blur-md px-5 text-sm font-medium text-foreground transition-colors hover:bg-surface disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <GoogleLogo className="h-4 w-4 shrink-0" />
        {loading ? "Redirecting…" : "Continue with Google"}
      </button>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

function GoogleLogo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path
        fill="#FFC107"
        d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12 s5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24 s8.955,20,20,20s20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"
      />
      <path
        fill="#FF3D00"
        d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039 l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"
      />
      <path
        fill="#4CAF50"
        d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36 c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z"
      />
      <path
        fill="#1976D2"
        d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002 l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z"
      />
    </svg>
  );
}
