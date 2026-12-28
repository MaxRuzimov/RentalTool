"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/payments/stripe";
import { releasePayoutForBooking } from "@/lib/payments/payout";
import { todayISODate, hoursUntil } from "@/lib/bookings/pricing";

// Attempt lockout threshold (payments-spec-phase4.md §4.5) — five attempts
// against a 6-digit (1-in-1,000,000) space keeps a dishonest owner's
// self-dealing brute-force chance negligible (~0.0005%) while still
// tolerating a couple of genuine typos.
const PIN_MAX_ATTEMPTS = 5;

export type BookingActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

// Exact copy strings from spec §11. Not exported — every export from a
// "use server" file must be an async function (see the task's bug-class
// (a) warning), so this stays a module-local const.
const COPY = {
  sessionExpired: "Your session has expired. Please log in again.",
  ownListing: "You can't request to rent your own listing.",
  noStartDate: "Please choose a start date.",
  pastStartDate: "Start date can't be in the past.",
  endBeforeStart: "End date must be on or after the start date.",
  conflictAtRequest:
    "Those dates aren't available — this tool is already booked then. Please choose different dates.",
  conflictAtApproval:
    "Couldn't approve — these dates were just booked by another approved request. Decline this request or ask the renter to choose different dates.",
  noPermission: "You do not have permission to manage this booking.",
  // spec docs/design/payments-spec-phase2.md §5.
  payoutsNotReady: "Set up payouts before approving requests — visit your profile to connect Stripe.",
  // spec docs/design/payments-spec-phase4.md §8 — a transferred payout can't
  // be clawed back through the app (Stripe would need the Transfer reversed
  // before/with the refund, which this phase doesn't build), so this reuses
  // the existing end-date-cutoff copy rather than inventing a new message.
  cannotCancelTransferred: "This booking can no longer be cancelled.",
  // spec docs/design/payments-spec-phase4.md §4.
  pickupAlreadyConfirmed: "Already confirmed.",
  pickupNotApproved: "This booking isn't ready for pickup confirmation yet.",
  pickupNoPayment: "This booking hasn't been paid for yet.",
  pickupLockedOut:
    "Too many incorrect attempts. The payout will still release automatically once the rental ends.",
  pickupWrongPin: "Incorrect PIN, please try again.",
  pickupConfirmedPending: "Confirmed — payout pending, will complete automatically.",
  pickupConfirmedPaid: "Confirmed — payout sent.",
};

function parseDates(formData: FormData): { start_date: string; end_date: string } | { error: string } {
  const start_date = String(formData.get("start_date") ?? "").trim();
  const end_date = String(formData.get("end_date") ?? "").trim();

  if (!start_date) {
    return { error: COPY.noStartDate };
  }
  if (start_date < todayISODate()) {
    return { error: COPY.pastStartDate };
  }
  if (!end_date || end_date < start_date) {
    return { error: COPY.endBeforeStart };
  }
  return { start_date, end_date };
}

/**
 * Creates a new booking request (spec §3.4). `renter_id` is always taken
 * from the authenticated session, never client input — same convention as
 * `listings.owner_id` in createListing.
 *
 * M14 fix: wrapped in try/catch as a backstop for unexpected failures (e.g.
 * a network error/timeout reaching Supabase) that aren't already surfaced as
 * a checked `{ data, error }` result below. `redirect()` on success
 * deliberately stays OUTSIDE the try block — see createListing's comment in
 * listings/actions.ts for why a blanket catch there would break it.
 */
export async function createBookingRequest(
  listingId: string,
  formData: FormData,
): Promise<BookingActionState> {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: COPY.sessionExpired };
    }

    const { data: listing } = await supabase
      .from("listings")
      .select("id, owner_id")
      .eq("id", listingId)
      .maybeSingle();

    if (!listing) {
      return { status: "error", message: "This listing is no longer available." };
    }

    // Defense-in-depth backstop for spec §3.1.C — the form shouldn't even be
    // reachable for an owner viewing their own listing, but a hand-built
    // request must still be rejected server-side.
    if (listing.owner_id === user.id) {
      return { status: "error", message: COPY.ownListing };
    }

    const parsed = parseDates(formData);
    if ("error" in parsed) {
      return { status: "error", message: parsed.error };
    }

    // Checkpoint 1 (spec §4). Runs — and must fully resolve — before the
    // INSERT below, so a request that fails the overlap check never partially
    // commits a row first (bug class explicitly called out for this task).
    const { data: hasConflict, error: overlapError } = await supabase.rpc(
      "booking_has_approved_overlap",
      {
        p_listing_id: listingId,
        p_start_date: parsed.start_date,
        p_end_date: parsed.end_date,
      },
    );

    if (overlapError) {
      console.error(overlapError);
      return { status: "error", message: "Could not check availability. Please try again." };
    }

    if (hasConflict) {
      return { status: "error", message: COPY.conflictAtRequest };
    }

    const { error } = await supabase.from("bookings").insert({
      listing_id: listingId,
      renter_id: user.id,
      start_date: parsed.start_date,
      end_date: parsed.end_date,
      status: "pending",
    });

    if (error) {
      console.error(error);
      return { status: "error", message: "Could not send your request. Please try again." };
    }
  } catch (err) {
    console.error("createBookingRequest: unexpected error", err);
    return { status: "error", message: "Could not send your request. Please try again." };
  }

  redirect("/bookings/mine?requestSent=1");
}

/**
 * Cancels a booking (spec §1's transition table): the renter can cancel a
 * `pending` or `approved` booking of theirs; the listing owner can only
 * cancel an `approved` booking. Any other attempt is rejected.
 *
 * M14 fix: wrapped in try/catch as a backstop for unexpected failures (e.g.
 * a network error/timeout reaching Supabase) that aren't already surfaced as
 * a checked `{ data, error }` result below — without it, such a failure
 * would throw all the way out of this Server Action with no friendly
 * message, and for a caller using a plain `await` (not `useActionState`,
 * which every caller of this action is — see CancelBookingButton) that
 * leaves the button stuck "Cancelling…" forever with no feedback.
 */
export async function cancelBooking(bookingId: string): Promise<BookingActionState> {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: COPY.sessionExpired };
    }

    const { data: booking } = await supabase
      .from("bookings")
      .select("id, status, renter_id, listing_id, start_date, end_date")
      .eq("id", bookingId)
      .maybeSingle();

    if (!booking) {
      return { status: "error", message: COPY.noPermission };
    }

    const isRenter = booking.renter_id === user.id;
    let isOwner = false;
    if (!isRenter) {
      const { data: listing } = await supabase
        .from("listings")
        .select("owner_id")
        .eq("id", booking.listing_id)
        .maybeSingle();
      isOwner = listing?.owner_id === user.id;
    }

    if (!isRenter && !isOwner) {
      return { status: "error", message: COPY.noPermission };
    }

    // Refunds (payments-spec-phase2.md §8) need this row regardless of which
    // branch below runs, and payments-spec-phase4.md §8's new transferred
    // check (right below) needs it too — fetched once, ahead of both. A
    // `pending` (never-completed) checkout, or no `payments` row at all, has
    // nothing to refund — this select uses the user's own session client,
    // not the service-role client: RLS's "payments_select_participant"
    // policy already permits it (isRenter/isOwner, just re-verified above).
    const { data: payment } = await supabase
      .from("payments")
      .select("id, status, stripe_payment_intent_id, amount_total_cents")
      .eq("booking_id", bookingId)
      .maybeSingle();

    // M14 fix: this is the real authorization boundary (the UI's "Cancel
    // request" button is UX only — same convention as every other action in
    // this file), so the "an already-ended approved booking can't be
    // cancelled" rule has to live here too, not just in the two pages that
    // render the button. Without this, a hand-built request could still
    // cancel a completed rental even after the button was hidden — which
    // would also silently break review eligibility, since createReview and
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
        console.error("cancelBooking: succeeded payment missing payment_intent id", payment.id);
        return { status: "error", message: "Could not process refund. Please try again." };
      }

      const hours = hoursUntil(booking.start_date);
      const isFullRefund = hours >= 48;

      try {
        const stripe = getStripe();
        await stripe.refunds.create({
          payment_intent: payment.stripe_payment_intent_id,
          // Full refund: omit `amount` entirely (refunds the whole charge).
          // Partial (<48h): 50% of what the renter was actually charged,
          // per spec §8 — comes out of the platform's own Stripe balance,
          // no Transfer to the owner has happened yet in this architecture.
          ...(isFullRefund ? {} : { amount: Math.round(payment.amount_total_cents * 0.5) }),
        });
      } catch (err) {
        console.error("cancelBooking: stripe refund failed", err);
        return { status: "error", message: "Could not process refund. Please try again." };
      }

      // Service-role write: `payments` has no `authenticated`-role update
      // policy at all (spec §3) — every write to it happens exclusively
      // through server-side service-role code.
      const service = createServiceClient();
      const { error: paymentUpdateError } = await service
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
          "cancelBooking: refund succeeded on Stripe but payments row update failed",
          paymentUpdateError,
        );
      }
    }

    const { error } = await supabase
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("id", bookingId);

    if (error) {
      console.error(error);
      return { status: "error", message: "Could not cancel this booking. Please try again." };
    }

    revalidatePath("/bookings/mine");
    revalidatePath("/bookings/owner-requests");
    return { status: "success" };
  } catch (err) {
    console.error("cancelBooking: unexpected error", err);
    return { status: "error", message: "Could not cancel this booking. Please try again." };
  }
}

/**
 * Approves a pending request (owner-only). Re-checks ownership server-side
 * (RLS is the real boundary; this is what lets us return a friendly error
 * instead of a silent no-op, same convention as updateListing) and re-runs
 * the availability check (checkpoint 2, spec §4) BEFORE the UPDATE — if a
 * conflict is found the booking stays `pending` (not auto-declined).
 *
 * M14 fix: wrapped in try/catch — same rationale as cancelBooking above.
 */
export async function approveBooking(bookingId: string): Promise<BookingActionState> {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: COPY.sessionExpired };
    }

    const { data: booking } = await supabase
      .from("bookings")
      .select("id, status, listing_id, start_date, end_date")
      .eq("id", bookingId)
      .maybeSingle();

    if (!booking) {
      return { status: "error", message: COPY.noPermission };
    }

    const { data: listing } = await supabase
      .from("listings")
      .select("owner_id, price_unit")
      .eq("id", booking.listing_id)
      .maybeSingle();

    if (!listing || listing.owner_id !== user.id) {
      return { status: "error", message: COPY.noPermission };
    }

    // Owner payout-readiness gate (payments-spec-phase2.md §5) — an owner
    // who hasn't completed Phase 1's Stripe Connect onboarding has no way
    // to ever be paid out once Phase 3 ships the Transfer, so a request
    // can't be approved into a paid-checkout flow for them. Scoped to
    // non-hourly listings only: hourly-priced listings have no checkout
    // flow at all this phase (spec §4, createCheckoutSession rejects them),
    // so Stripe onboarding has no bearing on them — gating their approval
    // on it would be a regression on the existing, previously-unconditional
    // free approval workflow. Pure additive guard clause otherwise: doesn't
    // change the existing overlap-check or `bookings.status` update logic.
    if (listing.price_unit !== "hour") {
      const { data: stripeAccount } = await supabase
        .from("stripe_accounts")
        .select("payouts_enabled")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!stripeAccount?.payouts_enabled) {
        return { status: "error", message: COPY.payoutsNotReady };
      }
    }

    if (booking.status !== "pending") {
      return { status: "error", message: "This request can no longer be approved." };
    }

    // Checkpoint 2 (spec §4) — the real safety net. Must run, and be checked,
    // before the UPDATE below: two pending requests can overlap each other
    // (checkpoint 1 never blocks pending-vs-pending), so this re-check against
    // what's now actually `approved` is what prevents a double-booking here.
    const { data: hasConflict, error: overlapError } = await supabase.rpc(
      "booking_has_approved_overlap",
      {
        p_listing_id: booking.listing_id,
        p_start_date: booking.start_date,
        p_end_date: booking.end_date,
        p_exclude_booking_id: booking.id,
      },
    );

    if (overlapError) {
      console.error(overlapError);
      return { status: "error", message: "Could not check availability. Please try again." };
    }

    if (hasConflict) {
      // Left `pending`, not auto-declined, per spec §4.
      return { status: "error", message: COPY.conflictAtApproval };
    }

    const { error } = await supabase
      .from("bookings")
      .update({ status: "approved" })
      .eq("id", bookingId);

    if (error) {
      console.error(error);
      return { status: "error", message: "Could not approve this request. Please try again." };
    }

    revalidatePath("/bookings/owner-requests");
    revalidatePath("/bookings/mine");
    return { status: "success" };
  } catch (err) {
    console.error("approveBooking: unexpected error", err);
    return { status: "error", message: "Could not approve this request. Please try again." };
  }
}

/**
 * Declines a pending request (owner-only). `pending` -> `declined` only —
 * spec §1: decline is not a valid transition from any other status.
 *
 * M14 fix: wrapped in try/catch — same rationale as cancelBooking above.
 */
export async function declineBooking(bookingId: string): Promise<BookingActionState> {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: COPY.sessionExpired };
    }

    const { data: booking } = await supabase
      .from("bookings")
      .select("id, status, listing_id")
      .eq("id", bookingId)
      .maybeSingle();

    if (!booking) {
      return { status: "error", message: COPY.noPermission };
    }

    const { data: listing } = await supabase
      .from("listings")
      .select("owner_id")
      .eq("id", booking.listing_id)
      .maybeSingle();

    if (!listing || listing.owner_id !== user.id) {
      return { status: "error", message: COPY.noPermission };
    }

    if (booking.status !== "pending") {
      return { status: "error", message: "This request can no longer be declined." };
    }

    const { error } = await supabase
      .from("bookings")
      .update({ status: "declined" })
      .eq("id", bookingId);

    if (error) {
      console.error(error);
      return { status: "error", message: "Could not decline this request. Please try again." };
    }

    revalidatePath("/bookings/owner-requests");
    revalidatePath("/bookings/mine");
    return { status: "success" };
  } catch (err) {
    console.error("declineBooking: unexpected error", err);
    return { status: "error", message: "Could not decline this request. Please try again." };
  }
}

/**
 * Confirms pickup (owner-only, payments-spec-phase4.md §4): the owner enters
 * the PIN the renter handed over in person (after inspecting the tool) and,
 * on a match, the payout releases immediately via `releasePayoutForBooking`
 * — the same Transfer logic Phase 3's daily cron job uses as its fallback
 * for a PIN that's never confirmed.
 *
 * Same conventions as approveBooking/declineBooking: re-verify session,
 * re-verify the caller owns the listing behind this booking, try/catch
 * backstop, friendly COPY messages.
 */
export async function confirmPickup(bookingId: string, enteredPin: string): Promise<BookingActionState> {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: COPY.sessionExpired };
    }

    const { data: booking } = await supabase
      .from("bookings")
      .select("id, status, listing_id")
      .eq("id", bookingId)
      .maybeSingle();

    if (!booking) {
      return { status: "error", message: COPY.noPermission };
    }

    const { data: listing } = await supabase
      .from("listings")
      .select("owner_id")
      .eq("id", booking.listing_id)
      .maybeSingle();

    if (!listing || listing.owner_id !== user.id) {
      return { status: "error", message: COPY.noPermission };
    }

    if (booking.status !== "approved") {
      return { status: "error", message: COPY.pickupNotApproved };
    }

    // The user's own session client is fine here — payments_select_participant
    // already permits the owner to read this (just re-verified above).
    const { data: payment } = await supabase
      .from("payments")
      .select("status")
      .eq("booking_id", bookingId)
      .maybeSingle();

    if (payment?.status === "transferred") {
      // Idempotent — matches the UI's own "already confirmed" state (§5):
      // a second submit (e.g. a slow network retry) isn't an error.
      return { status: "success", message: COPY.pickupAlreadyConfirmed };
    }

    if (payment?.status !== "succeeded") {
      return { status: "error", message: COPY.pickupNoPayment };
    }

    // The owner has no RLS-granted read path to booking_pickup_pins at all,
    // by design (spec §2) — this Server Action's own server-side code is
    // the only thing allowed to read the real value, purely for comparison,
    // and must never echo it back in any response.
    const service = createServiceClient();
    const { data: pinRow, error: pinFetchError } = await service
      .from("booking_pickup_pins")
      .select("pin, attempts, confirmed_at")
      .eq("booking_id", bookingId)
      .maybeSingle();

    if (pinFetchError || !pinRow) {
      console.error("confirmPickup: failed to fetch pickup pin", bookingId, pinFetchError);
      return { status: "error", message: "Could not verify this PIN. Please try again." };
    }

    // Attempt lockout (spec §4.5): checked before comparing, so a 6th
    // attempt — even the genuinely correct PIN — is rejected without ever
    // touching `confirmed_at`. This early read-based check is just a cheap
    // short-circuit for the common case; a correct PIN racing a concurrent
    // lockout isn't a security concern (you'd need the real PIN either
    // way), so it doesn't need the atomic path below.
    if (pinRow.attempts >= PIN_MAX_ATTEMPTS) {
      return { status: "error", message: COPY.pickupLockedOut };
    }

    if (enteredPin !== pinRow.pin) {
      // Code review finding: a plain "read attempts, then write attempts+1"
      // is a non-atomic race — concurrent wrong-PIN submissions (e.g. a
      // dishonest owner scripting parallel requests) could all read the
      // same stale `attempts` and all write the same `+1`, spending many
      // real guesses per unit of counter advancement. A single atomic
      // `UPDATE ... RETURNING` (increment_pickup_pin_attempt, guarded by
      // `attempts < max_attempts` in the same statement) closes this: once
      // the counter has genuinely reached the limit, every subsequent
      // concurrent increment attempt correctly fails to match and reports
      // locked-out instead of silently allowing more guesses through.
      const { data: newAttempts, error: attemptError } = await service.rpc(
        "increment_pickup_pin_attempt",
        { p_booking_id: bookingId, p_max_attempts: PIN_MAX_ATTEMPTS },
      );

      if (attemptError) {
        console.error("confirmPickup: failed to record incorrect attempt", bookingId, attemptError);
        return { status: "error", message: COPY.pickupWrongPin };
      }

      if (newAttempts === null) {
        // The atomic increment found attempts already >= max_attempts (a
        // concurrent request got there first) — report lockout, not a
        // generic wrong-PIN error.
        return { status: "error", message: COPY.pickupLockedOut };
      }

      return { status: "error", message: COPY.pickupWrongPin };
    }

    // Record of "the correct PIN was entered," independent of whether the
    // payout transfer itself succeeds below (spec §4.7).
    const { error: confirmError } = await service
      .from("booking_pickup_pins")
      .update({ confirmed_at: new Date().toISOString() })
      .eq("booking_id", bookingId);

    if (confirmError) {
      console.error("confirmPickup: failed to record confirmed_at", bookingId, confirmError);
    }

    const payoutResult = await releasePayoutForBooking(bookingId);

    revalidatePath("/bookings/owner-requests");
    revalidatePath("/bookings/mine");

    if (payoutResult.status === "success") {
      return { status: "success", message: COPY.pickupConfirmedPaid };
    }

    // The PIN match is real and recorded either way — Phase 3's daily cron
    // will pick this exact booking up on its next run since `completed_at`
    // stays null when the transfer attempt fails (e.g. the owner's
    // payouts_enabled somehow lapsed since approval — an existing,
    // already-documented Phase 3 §7 edge case).
    console.error("confirmPickup: payout release failed after a confirmed pin", bookingId, payoutResult.message);
    return { status: "success", message: COPY.pickupConfirmedPending };
  } catch (err) {
    console.error("confirmPickup: unexpected error", err);
    return { status: "error", message: "Could not confirm pickup. Please try again." };
  }
}
