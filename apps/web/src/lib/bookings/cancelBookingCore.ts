/**
 * Audit fixes batch 1, item 8 (docs/design/audit-fixes-batch1-spec.md) — the
 * single worst finding: mobile's `cancelBooking` wrote `status: 'cancelled'`
 * straight to the DB with none of web's `cancelBooking` protections (no
 * Stripe refund ever issued, no guard against cancelling a `transferred`
 * payout, no guard against cancelling an already-ended `approved` booking).
 * Refunding requires the Stripe *secret* key and the service-role Supabase
 * client — both only exist in the Next.js web server, never on a mobile
 * device — so this can't simply be ported to mobile's own code.
 *
 * Fix (mirrors the `releasePayoutForBooking` extraction precedent from
 * Phase 4, apps/web/src/lib/payments/payout.ts): the entire body of what was
 * web's `cancelBooking` Server Action, minus session verification, lives
 * here as a plain function that takes an already-authenticated `userId`
 * instead of pulling it from a Next.js session cookie. This makes it
 * callable from two different authentication contexts:
 *   - apps/web/src/app/bookings/actions.ts's `cancelBooking` Server Action
 *     (thin wrapper: verify the cookie session, call this, revalidatePath,
 *     return the result) — web's existing behavior is unchanged.
 *   - apps/web/src/app/api/bookings/[id]/cancel/route.ts (new Route
 *     Handler, verifies a bearer token instead) — this is what the mobile
 *     app's own `cancelBooking` now calls over HTTP, since it has no way to
 *     safely hold the Stripe secret key or service-role key itself.
 *
 * Uses the service-role client throughout (unlike the original inline
 * version, which used the caller's session client for reads) since it has
 * no session/cookies to work with when called from the bearer-token route
 * — this function re-derives and checks "is this userId the renter or the
 * listing's owner" itself below, which is the real authorization boundary
 * either way (RLS was never the only thing enforcing this: the original
 * code already re-checked isRenter/isOwner independently of what RLS let
 * the select return).
 */
import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/payments/stripe";
import { todayISODate, hoursUntil } from "@/lib/bookings/pricing";

export type BookingActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

const COPY = {
  noPermission: "You do not have permission to manage this booking.",
  cannotCancelTransferred: "This booking can no longer be cancelled.",
};

export async function cancelBookingCore(bookingId: string, userId: string): Promise<BookingActionState> {
  const supabase = createServiceClient();

  try {
    const { data: booking } = await supabase
      .from("bookings")
      .select("id, status, renter_id, listing_id, start_date, end_date")
      .eq("id", bookingId)
      .maybeSingle();

    if (!booking) {
      return { status: "error", message: COPY.noPermission };
    }

    const isRenter = booking.renter_id === userId;
    let isOwner = false;
    if (!isRenter) {
      const { data: listing } = await supabase
        .from("listings")
        .select("owner_id")
        .eq("id", booking.listing_id)
        .maybeSingle();
      isOwner = listing?.owner_id === userId;
    }

    if (!isRenter && !isOwner) {
      return { status: "error", message: COPY.noPermission };
    }

    // Refunds (payments-spec-phase2.md §8) need this row regardless of which
    // branch below runs, and payments-spec-phase4.md §8's transferred check
    // (right below) needs it too — fetched once, ahead of both.
    const { data: payment } = await supabase
      .from("payments")
      .select("id, status, stripe_payment_intent_id, amount_total_cents")
      .eq("booking_id", bookingId)
      .maybeSingle();

    // This is the real authorization boundary (any UI button is UX only),
    // so "an already-ended approved booking can't be cancelled" has to live
    // here too. Without this, a hand-built request could still cancel a
    // completed rental even after the button was hidden — which would also
    // silently break review eligibility, since createReview and
    // /bookings/mine's review slot both require `status = 'approved'`.
    //
    // payments-spec-phase4.md §8: once a payout has actually been
    // transferred to the owner (now possible *before* end_date, via
    // confirmPickup), refunding the original charge would need Stripe to
    // reverse the associated Transfer first — real additional complexity
    // this phase doesn't build. So a `transferred` payment blocks
    // cancellation through the app entirely, same copy as the end-date
    // cutoff below.
    const allowed =
      payment?.status !== "transferred" &&
      ((booking.status === "pending" && isRenter) ||
        (booking.status === "approved" && (isRenter || isOwner) && booking.end_date >= todayISODate()));

    if (!allowed) {
      return { status: "error", message: COPY.cannotCancelTransferred };
    }

    if (payment?.status === "succeeded") {
      if (!payment.stripe_payment_intent_id) {
        console.error("cancelBookingCore: succeeded payment missing payment_intent id", payment.id);
        return { status: "error", message: "Could not process refund. Please try again." };
      }

      const hours = hoursUntil(booking.start_date);
      const isFullRefund = hours >= 48;

      try {
        const stripe = getStripe();
        await stripe.refunds.create(
          {
            payment_intent: payment.stripe_payment_intent_id,
            // Full refund: omit `amount` entirely (refunds the whole
            // charge). Partial (<48h): 50% of what the renter was actually
            // charged, per spec §8 — comes out of the platform's own
            // Stripe balance, no Transfer to the owner has happened yet in
            // this architecture.
            ...(isFullRefund ? {} : { amount: Math.round(payment.amount_total_cents * 0.5) }),
          },
          // Audit fixes batch 1, item 5: idempotency key, same convention
          // as payout.ts's existing `payout-${bookingId}` key — closes the
          // double-refund race from two concurrent cancelBooking calls.
          { idempotencyKey: `refund-${bookingId}` },
        );
      } catch (err) {
        console.error("cancelBookingCore: stripe refund failed", err);
        return { status: "error", message: "Could not process refund. Please try again." };
      }

      const { error: paymentUpdateError } = await supabase
        .from("payments")
        .update({ status: isFullRefund ? "refunded" : "partially_refunded" })
        .eq("id", payment.id);

      if (paymentUpdateError) {
        // The refund already succeeded on Stripe's side at this point — not
        // recording it is a data-consistency bug worth logging loudly, but
        // the money has genuinely moved, so the booking cancellation below
        // still proceeds (the alternative — leaving the booking `approved`
        // after a real refund already happened — would be worse).
        console.error(
          "cancelBookingCore: refund succeeded on Stripe but payments row update failed",
          paymentUpdateError,
        );
      }
    }

    const { error } = await supabase.from("bookings").update({ status: "cancelled" }).eq("id", bookingId);

    if (error) {
      console.error(error);
      return { status: "error", message: "Could not cancel this booking. Please try again." };
    }

    return { status: "success" };
  } catch (err) {
    console.error("cancelBookingCore: unexpected error", err);
    return { status: "error", message: "Could not cancel this booking. Please try again." };
  }
}
