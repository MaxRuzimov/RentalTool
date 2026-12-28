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
 */
export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
