import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/payments/stripe";
import { todayISODate } from "@/lib/bookings/pricing";

// Stripe SDK needs Node, not Edge — same reasoning as the webhook route.
export const runtime = "nodejs";

type EligiblePayment = {
  id: string;
  stripe_charge_id: string | null;
  amount_rental_cents: number;
  booking_id: string;
  bookings: {
    id: string;
    listing_id: string;
    listings: { id: string; owner_id: string } | null;
  } | null;
};

/**
 * Daily Vercel Cron job (vercel.json, payments-spec-phase3.md §2/§6):
 * releases the owner's share of an already-paid, now-ended rental via a
 * real Stripe `Transfer`, moving it out of the platform's balance (where
 * Phase 2's "separate charges and transfers" checkout deliberately held it)
 * into the owner's connected account. No "current user" — this is Vercel's
 * own scheduler hitting this route, authenticated only by `CRON_SECRET`
 * below, same posture as the Stripe webhook route is authenticated only by
 * its signature check.
 */
export async function GET(request: Request): Promise<Response> {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  // `CRON_SECRET` unset must reject everything, not silently allow (spec
  // §6) — the inverse of the webhook's "unconfigured means skip
  // verification" bug class: here, unconfigured means "lock the door."
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabase = createServiceClient();
  const stripe = getStripe();

  let processed = 0;
  let failed = 0;

  try {
    // Eligibility (spec §3): payments-rows-first (the smaller, more
    // selective table), inner-joined to its booking via the real
    // `payments.booking_id` FK so the `bookings.*` filters below apply as
    // actual WHERE conditions, not just shaping already-matched rows.
    // `stripe_accounts` has no FK relationship to `listings`/`bookings` (it
    // keys off `profiles`, same as `listings.owner_id`), so PostgREST can't
    // embed it here — owner payout-readiness is checked in a second,
    // separate query below instead.
    const { data: candidates, error } = await supabase
      .from("payments")
      .select(
        "id, stripe_charge_id, amount_rental_cents, booking_id, bookings!inner(id, listing_id, listings(id, owner_id))",
      )
      .eq("status", "succeeded")
      .eq("bookings.status", "approved")
      .lt("bookings.end_date", todayISODate())
      .is("bookings.completed_at", null);

    if (error) {
      console.error("release-payouts: failed to query eligible payments", error);
      return Response.json({ processed, failed }, { status: 500 });
    }

    const rows = (candidates ?? []) as unknown as EligiblePayment[];

    if (rows.length === 0) {
      return Response.json({ processed, failed });
    }

    const ownerIds = [
      ...new Set(
        rows
          .map((row) => row.bookings?.listings?.owner_id)
          .filter((ownerId): ownerId is string => Boolean(ownerId)),
      ),
    ];

    const { data: stripeAccounts, error: accountsError } = await supabase
      .from("stripe_accounts")
      .select("user_id, stripe_account_id, payouts_enabled")
      .in("user_id", ownerIds);

    if (accountsError) {
      console.error("release-payouts: failed to query stripe_accounts", accountsError);
      return Response.json({ processed, failed }, { status: 500 });
    }

    const accountByOwnerId = new Map((stripeAccounts ?? []).map((account) => [account.user_id, account]));

    for (const row of rows) {
      const bookingId = row.bookings?.id;
      const ownerId = row.bookings?.listings?.owner_id;

      if (!bookingId || !ownerId) {
        console.error("release-payouts: candidate missing booking/listing data", row.id);
        failed++;
        continue;
      }

      // An owner who disconnected Stripe or lost payouts_enabled since
      // approval (spec §7, out of scope) simply isn't picked up this run —
      // `completed_at` stays null, so this booking is still eligible and
      // gets retried automatically once the owner's account is fixed. Not
      // a failure, just not ready; must not be counted or logged as one,
      // and (critically) must never reach the Transfer call below.
      const stripeAccount = accountByOwnerId.get(ownerId);
      if (!stripeAccount?.payouts_enabled) {
        continue;
      }

      try {
        // source_transaction (spec §4) ties the Transfer to the original
        // charge — correct for "separate charges and transfers" so a later
        // dispute debits the platform's balance, not the connected
        // account's. Fallback to a plain Transfer (draws from the
        // platform's general available balance) only for the gap spec §4
        // calls out: a payment whose charge id was never captured.
        //
        // Idempotency key keyed on booking id (code review finding): without
        // it, a Transfer that succeeds but is followed by a failed
        // `payments`/`bookings` update below leaves `completed_at` null, so
        // the next run's eligibility query would select this exact booking
        // again and call `transfers.create` a second time — a real
        // duplicate movement of money. With the key, Stripe returns the
        // same Transfer object for a retried call instead of creating a
        // second one.
        const transfer = await stripe.transfers.create(
          {
            amount: row.amount_rental_cents,
            currency: "cad",
            destination: stripeAccount.stripe_account_id,
            transfer_group: bookingId,
            ...(row.stripe_charge_id ? { source_transaction: row.stripe_charge_id } : {}),
          },
          { idempotencyKey: `payout-${bookingId}` },
        );

        // Both updates mark this booking "done" (spec §5) — completed_at is
        // this job's own idempotency guard for its next run. If either
        // write fails here the Transfer has still genuinely happened on
        // Stripe's side; log loudly rather than throw, since re-running
        // this booking next time (completed_at never got set) would
        // double-transfer it — a bug worth a human looking at, not a
        // silent retry.
        const { error: paymentUpdateError } = await supabase
          .from("payments")
          .update({ status: "transferred", stripe_transfer_id: transfer.id })
          .eq("id", row.id);

        if (paymentUpdateError) {
          console.error(
            "release-payouts: payment row update failed after a real transfer succeeded",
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
            "release-payouts: booking.completed_at update failed after a real transfer succeeded",
            bookingId,
            transfer.id,
            bookingUpdateError,
          );
        }

        processed++;
      } catch (err) {
        // One owner's bad Connect state (or any other per-row Stripe
        // failure) must not block the rest of the batch (spec §5/§6) — log
        // and move on; completed_at was never set, so tomorrow's run
        // retries this exact booking.
        console.error("release-payouts: transfer failed", bookingId, err);
        failed++;
      }
    }

    return Response.json({ processed, failed });
  } catch (err) {
    console.error("release-payouts: unexpected error", err);
    return Response.json({ processed, failed }, { status: 500 });
  }
}
