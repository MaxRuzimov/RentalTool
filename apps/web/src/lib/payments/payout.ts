import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/payments/stripe";

export type ReleasePayoutResult = { status: "success" } | { status: "error"; message: string };

/**
 * Releases a single booking's owner payout via a real Stripe `Transfer`
 * (payments-spec-phase3.md §4/§5). Extracted out of the release-payouts cron
 * route (payments-spec-phase4.md §7) so both the daily cron job and
 * `confirmPickup` (phase4 §4, instant payout on a correct pickup PIN) call
 * the exact same Transfer-and-DB-update logic — two possible callers racing
 * for the same booking is exactly the "overlapping invocations" scenario the
 * `payout-${bookingId}` Stripe idempotency key below already closes (spec
 * §6), so this is a pure refactor, not a behavior change to the cron path.
 *
 * Single-row version of the cron route's own batch query: looks up that one
 * booking's `payments` row, listing owner, and `stripe_accounts` row itself.
 * Uses the service-role client throughout — this runs from both an
 * unauthenticated cron request and a Server Action that's already verified
 * its own caller is the listing owner, so no session-scoped client is ever
 * the right choice here.
 */
export async function releasePayoutForBooking(bookingId: string): Promise<ReleasePayoutResult> {
  const supabase = createServiceClient();
  const stripe = getStripe();

  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .select("id, status, stripe_charge_id, amount_rental_cents")
    .eq("booking_id", bookingId)
    .maybeSingle();

  if (paymentError) {
    console.error("releasePayoutForBooking: failed to query payment", bookingId, paymentError);
    return { status: "error", message: "Could not look up this booking's payment." };
  }

  if (!payment || payment.status !== "succeeded") {
    // Already transferred (or never paid) — not an error, just nothing to do.
    // Callers that need to distinguish "already done" from "not ready" check
    // `payments.status` themselves before calling this (confirmPickup §4.3).
    return { status: "error", message: "This booking has no payout to release." };
  }

  const { data: booking, error: bookingError } = await supabase
    .from("bookings")
    .select("id, listing_id, completed_at, listings(owner_id)")
    .eq("id", bookingId)
    .maybeSingle();

  const ownerId = (booking as unknown as { listings: { owner_id: string } | null } | null)?.listings
    ?.owner_id;

  if (bookingError || !booking || !ownerId) {
    console.error("releasePayoutForBooking: failed to query booking/listing", bookingId, bookingError);
    return { status: "error", message: "Could not look up this booking's listing." };
  }

  if (booking.completed_at) {
    // Idempotency guard (spec §6): the other path (cron vs. confirmPickup)
    // already released this payout. Not an error — a safe no-op.
    return { status: "success" };
  }

  const { data: stripeAccount, error: accountError } = await supabase
    .from("stripe_accounts")
    .select("stripe_account_id, payouts_enabled")
    .eq("user_id", ownerId)
    .maybeSingle();

  if (accountError) {
    console.error("releasePayoutForBooking: failed to query stripe_accounts", bookingId, accountError);
    return { status: "error", message: "Could not look up the owner's payout account." };
  }

  // An owner who disconnected Stripe or lost payouts_enabled since approval
  // (spec §7 of phase3, out of scope) simply isn't paid out this call —
  // `completed_at` stays null, so Phase 3's daily cron retries this exact
  // booking automatically once the owner's account is fixed.
  if (!stripeAccount?.payouts_enabled) {
    return { status: "error", message: "The owner's payout account isn't ready yet." };
  }

  try {
    // source_transaction (spec §4) ties the Transfer to the original charge
    // — correct for "separate charges and transfers" so a later dispute
    // debits the platform's balance, not the connected account's. Fallback
    // to a plain Transfer only for the gap spec §4 calls out: a payment
    // whose charge id was never captured.
    //
    // Idempotency key keyed on booking id: without it, a Transfer that
    // succeeds but is followed by a failed DB update below leaves
    // `completed_at` null, so a retry (cron's next run, or a second
    // confirmPickup call) would call `transfers.create` a second time — a
    // real duplicate movement of money. With the key, Stripe returns the
    // same Transfer object for a retried call instead of creating a second
    // one.
    const transfer = await stripe.transfers.create(
      {
        amount: payment.amount_rental_cents,
        currency: "cad",
        destination: stripeAccount.stripe_account_id,
        transfer_group: bookingId,
        ...(payment.stripe_charge_id ? { source_transaction: payment.stripe_charge_id } : {}),
      },
      { idempotencyKey: `payout-${bookingId}` },
    );

    // Both updates mark this booking "done" — completed_at is the
    // idempotency guard both callers rely on. If either write fails here the
    // Transfer has still genuinely happened on Stripe's side; log loudly
    // rather than throw, since re-running this booking later (completed_at
    // never got set) would double-transfer it — a bug worth a human looking
    // at, not a silent retry.
    const { error: paymentUpdateError } = await supabase
      .from("payments")
      .update({ status: "transferred", stripe_transfer_id: transfer.id })
      .eq("id", payment.id);

    if (paymentUpdateError) {
      console.error(
        "releasePayoutForBooking: payment row update failed after a real transfer succeeded",
        bookingId,
        transfer.id,
        paymentUpdateError,
      );
    }

    const { error: bookingUpdateError } = await supabase
      .from("bookings")
      .update({ completed_at: new Date().toISOString() })
      .eq("id", bookingId);

    if (bookingUpdateError) {
      console.error(
        "releasePayoutForBooking: booking.completed_at update failed after a real transfer succeeded",
        bookingId,
        transfer.id,
        bookingUpdateError,
      );
    }

    return { status: "success" };
  } catch (err) {
    console.error("releasePayoutForBooking: transfer failed", bookingId, err);
    return { status: "error", message: "Could not release the payout. Please try again later." };
  }
}
