import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/payments/stripe";
import PayoutsSetupButton from "./PayoutsSetupButton";

// Route protection (same convention as /profile): server-side check, not a
// client-only redirect, so a signed-out visitor never sees a flash of
// protected content.
export default async function PayoutsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirectTo=/profile/payouts");
  }

  // RLS's "stripe_accounts_select_own" policy (auth.uid() = user_id) is
  // what actually authorizes this — the `.eq("user_id", ...)` below just
  // targets the right row.
  const { data: account } = await supabase
    .from("stripe_accounts")
    .select("stripe_account_id, payouts_enabled, details_submitted")
    .eq("user_id", user.id)
    .maybeSingle();

  let payoutsEnabled = account?.payouts_enabled ?? false;
  let detailsSubmitted = account?.details_submitted ?? false;

  // Spec §3.2: "On return from Stripe ... re-fetch the account from Stripe
  // and update the stripe_accounts row ... before rendering" — there's no
  // webhook yet, so this on-every-load refresh (whenever a row already
  // exists) is the only way `payouts_enabled`/`details_submitted` ever get
  // updated after the account was first created.
  if (account?.stripe_account_id) {
    try {
      const stripeAccount = await getStripe().accounts.retrieve(account.stripe_account_id);
      payoutsEnabled = stripeAccount.payouts_enabled ?? false;
      detailsSubmitted = stripeAccount.details_submitted ?? false;

      if (
        payoutsEnabled !== account.payouts_enabled ||
        detailsSubmitted !== account.details_submitted
      ) {
        await supabase
          .from("stripe_accounts")
          .update({ payouts_enabled: payoutsEnabled, details_submitted: detailsSubmitted })
          .eq("user_id", user.id);
      }
    } catch (err) {
      // Stripe being unreachable shouldn't break this page — fall back to
      // the last values this app already had on file (set above) and let
      // the user retry (e.g. by reloading, or by clicking the setup button
      // again, which also re-fetches/creates an Account Link).
      console.error("PayoutsPage: stripe.accounts.retrieve failed", err);
    }
  }

  const status: "none" | "incomplete" | "pending" | "enabled" = payoutsEnabled
    ? "enabled"
    : !detailsSubmitted
      ? "incomplete"
      : "pending";

  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-gradient-to-br from-primary/15 via-surface-muted to-accent/10 px-4 py-16">
      <div className="pointer-events-none absolute -top-16 -left-16 h-64 w-64 rounded-full bg-primary/20 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-16 -right-16 h-64 w-64 rounded-full bg-accent/20 blur-3xl" aria-hidden="true" />

      <div className="relative w-full max-w-md rounded-[1.75rem] bg-surface/80 p-8 backdrop-blur-md shadow-[0_1px_3px_rgba(0,0,0,0.06),0_8px_24px_-4px_rgba(0,0,0,0.08)]">
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Payouts
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Get paid for the tools you rent out.
        </p>

        {status === "enabled" && (
          <div className="mt-6 rounded-2xl bg-success-bg px-4 py-3 text-sm text-success-foreground">
            Payouts are set up. You&apos;re ready to receive payments for your listings once
            booking payments launch.
          </div>
        )}

        {status === "pending" && (
          <>
            <div className="mt-6 rounded-2xl bg-warning-bg px-4 py-3 text-sm text-warning-foreground">
              Your details were submitted and are being reviewed by Stripe. This can take a few
              minutes — check back shortly, or continue if Stripe asked for more information.
            </div>
            <PayoutsSetupButton label="Continue setup" className="mt-4" />
          </>
        )}

        {status === "incomplete" && (
          <>
            <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">
              RentalTool uses Stripe to send owners their share of each booking. Set up your
              payout account to start receiving payments — Stripe collects your identity and
              bank details directly, RentalTool never sees or stores them.
            </p>
            <PayoutsSetupButton label="Set up payouts" className="mt-4" />
          </>
        )}
      </div>
    </div>
  );
}
