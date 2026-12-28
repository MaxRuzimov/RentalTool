"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getStripe } from "./stripe";

export type OnboardingLinkState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "success"; url: string };

/**
 * Builds the absolute `/profile/payouts` URL to use as both the Account
 * Link's `refresh_url` and `return_url` (spec §3.1). Derived from the
 * incoming request's own headers rather than a hardcoded env var — this
 * app has no existing `NEXT_PUBLIC_SITE_URL`-style convention to reuse, and
 * this keeps it correct across local dev / preview / production without
 * adding one just for this.
 */
async function getPayoutsPageUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") || host?.startsWith("127.0.0.1") ? "http" : "https");
  return `${proto}://${host}/profile/payouts`;
}

/**
 * Starts (or resumes) Stripe Connect Express onboarding for the current
 * user (spec §3.1). Re-verifies the session server-side — never trusts a
 * client-supplied user id, same convention as every other Server Action in
 * this codebase (toggleFavorite, updateProfile, createBookingRequest).
 *
 * Returns the Account Link URL rather than redirecting itself: the Account
 * Link points at Stripe's own hosted domain, not a route inside this app,
 * so the calling Client Component navigates there itself
 * (`window.location.href = url`) rather than this action calling
 * `next/navigation`'s `redirect()` (which is for internal routes).
 */
export async function createStripeConnectOnboardingLink(): Promise<OnboardingLinkState> {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: "Your session has expired. Please log in again." };
    }

    const stripe = getStripe();

    const { data: existingAccount, error: selectError } = await supabase
      .from("stripe_accounts")
      .select("stripe_account_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (selectError) {
      console.error("createStripeConnectOnboardingLink: select failed", selectError);
      return { status: "error", message: "Could not start payout setup. Please try again." };
    }

    let stripeAccountId = existingAccount?.stripe_account_id;

    if (!stripeAccountId) {
      // Deviation from spec §3.1's literal `accounts.create({ type:
      // 'express', ... })`: that legacy v1 "Accounts v1" shape is rejected
      // by this specific platform account with "Stripe no longer
      // recommends Accounts v1 for new Connect integrations" — this Stripe
      // account was provisioned after Stripe's v1→v2 Accounts migration
      // cutoff, so it requires the newer v2 Accounts API
      // (`stripe.v2.core.accounts.create`) instead, confirmed against the
      // real sandbox while building this (not a guess from docs alone).
      // `dashboard: "express"` + the `merchant`/`recipient` configuration
      // below is the v2 equivalent of a v1 `type: "express"` account
      // (see docs.stripe.com/connect/accounts-v2/connected-account-configuration
      // and docs.stripe.com/connect/risk-management/connected-accounts-with-managed-risk).
      // `recipient.capabilities.stripe_balance.stripe_transfers` is what a
      // later phase's `Transfer` call (per payments-spec.md's "separate
      // charges and transfers" architecture) will actually need. The
      // `merchant.capabilities.card_payments` request alongside it isn't
      // strictly required by that architecture (the owner's connected
      // account never processes a direct charge in this design) — it's
      // included because this platform's current risk/compliance settings
      // only allow `losses_collector: "stripe"` (Stripe-managed risk) when
      // a `merchant` configuration is present; a recipient-only account is
      // rejected unless `losses_collector` is `"application"`, which this
      // platform isn't yet approved for. Once Max reviews the platform's
      // risk settings in the Stripe Dashboard (Settings → Connect →
      // Platform profile), the next phase should re-check whether the
      // `merchant` configuration is still needed or can be dropped.
      const v2Account = await stripe.v2.core.accounts.create({
        contact_email: user.email,
        dashboard: "express",
        identity: { country: "ca" },
        defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
        configuration: {
          merchant: { capabilities: { card_payments: { requested: true } } },
          recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
        },
      });
      stripeAccountId = v2Account.id;

      const { error: insertError } = await supabase.from("stripe_accounts").insert({
        user_id: user.id,
        stripe_account_id: stripeAccountId,
      });

      if (insertError) {
        // 23505 = unique-violation — a race with another request for the
        // same user that already created the row (e.g. a double click).
        // Re-select and proceed with the row that won, same race-safety
        // convention as toggleFavorite's unique-constraint handling.
        if (insertError.code === "23505") {
          const { data: raced } = await supabase
            .from("stripe_accounts")
            .select("stripe_account_id")
            .eq("user_id", user.id)
            .maybeSingle();
          if (raced?.stripe_account_id) {
            stripeAccountId = raced.stripe_account_id;
          }
        } else {
          console.error("createStripeConnectOnboardingLink: insert failed", insertError);
          return { status: "error", message: "Could not start payout setup. Please try again." };
        }
      }
    }

    const payoutsUrl = await getPayoutsPageUrl();

    const accountLink = await stripe.accountLinks.create({
      account: stripeAccountId,
      type: "account_onboarding",
      refresh_url: payoutsUrl,
      return_url: payoutsUrl,
    });

    return { status: "success", url: accountLink.url };
  } catch (err) {
    console.error("createStripeConnectOnboardingLink: unexpected error", err);
    return { status: "error", message: "Could not start payout setup. Please try again." };
  }
}
