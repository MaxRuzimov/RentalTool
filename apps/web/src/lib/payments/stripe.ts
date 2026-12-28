import Stripe from "stripe";

/**
 * Shared server-side Stripe client (test mode, per
 * docs/design/payments-spec.md). `STRIPE_SECRET_KEY` lives in
 * apps/web/.env.local (not committed) — never imported into any Client
 * Component, same "secret stays server-side" boundary as every Supabase
 * server client in this codebase.
 *
 * No `apiVersion` pin: this project has no existing Stripe integration to
 * stay pinned against, so the installed SDK's own default (its bundled
 * current API version) is used rather than hand-picking one that would
 * just need updating alongside the SDK anyway.
 *
 * Built lazily, not as a module-level `new Stripe(...)` — until Max adds
 * `STRIPE_SECRET_KEY` to Vercel (see payments-spec.md), the env var is
 * unset in every deploy and in CI, and the Stripe SDK throws immediately on
 * construction with a missing key ("Neither apiKey nor config.authenticator
 * provided"). A module-level throw crashes `next build` entirely (it
 * evaluates every imported module while collecting page data), taking down
 * the whole site's build, not just the one payouts page — same "must not
 * crash the build when unconfigured" requirement this codebase already
 * applies to Sentry's DSN (`instrumentation-client.ts`). `getStripe()` only
 * throws when something actually calls it without a key configured, at
 * which point the caller's own try/catch (both current call sites already
 * have one) turns it into a normal error response instead of a build/server
 * crash.
 */
let stripeClient: Stripe | null = null;

export function getStripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY is not set");
  }
  if (!stripeClient) {
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return stripeClient;
}
