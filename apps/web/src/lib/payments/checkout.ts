"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "./stripe";
import { computeCheckoutAmounts } from "./pricing";
import { dayCount, estimatePrice } from "@/lib/bookings/pricing";

export type CheckoutState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "success"; url: string };

/**
 * Builds the absolute `/bookings/mine` URL to use as both the Checkout
 * Session's `success_url` and `cancel_url` (spec §6.2) — same
 * headers-derived-origin convention as `payments/actions.ts`'s
 * `getPayoutsPageUrl()`, kept local here rather than shared since each call
 * site needs a different destination path.
 */
async function getBookingsMineUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto =
    h.get("x-forwarded-proto") ??
    (host?.startsWith("localhost") || host?.startsWith("127.0.0.1") ? "http" : "https");
  return `${proto}://${host}/bookings/mine`;
}

/**
 * Starts (or resumes) a Stripe Checkout Session for an already-approved
 * booking (spec §6.2). Re-verifies the session server-side and re-fetches
 * the booking to confirm the caller is actually its renter — never trusts
 * a client-supplied booking id's ownership, same convention as every other
 * action in this codebase.
 *
 * Returns the Checkout Session URL rather than redirecting itself: the
 * destination is Stripe's own hosted Checkout domain, not a route inside
 * this app, so the calling Client Component navigates there itself
 * (`window.location.href = url`), same pattern as `PayoutsSetupButton`.
 */
export async function createCheckoutSession(bookingId: string): Promise<CheckoutState> {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: "Your session has expired. Please log in again." };
    }

    const { data: booking } = await supabase
      .from("bookings")
      .select(
        "id, status, renter_id, start_date, end_date, locked_price_amount, locked_price_unit, listings(price_amount, price_unit, title)",
      )
      .eq("id", bookingId)
      .maybeSingle();

    const listing = (booking as unknown as {
      listings: { price_amount: number; price_unit: string; title: string } | null;
    } | null)?.listings;

    if (!booking || booking.renter_id !== user.id) {
      return { status: "error", message: "You do not have permission to pay for this booking." };
    }

    if (booking.status !== "approved") {
      return { status: "error", message: "This booking isn't ready to be paid for yet." };
    }

    if (!listing) {
      return { status: "error", message: "This listing is no longer available." };
    }

    // Audit fixes batch 1, item 3: prefer the price locked onto the booking
    // at request-creation time (createBookingRequest) over the listing's
    // live price — an owner editing the listing's price between approval
    // and checkout must never change what the renter is actually charged.
    // Falls back to the live `listings` value only for bookings created
    // before this migration, which have no locked price at all.
    const priceAmount = booking.locked_price_amount ?? listing.price_amount;
    const priceUnit = booking.locked_price_unit ?? listing.price_unit;

    // Hourly carve-out (spec §4) — estimatePrice() has no deterministic
    // total for an hourly-priced listing; reject explicitly rather than
    // silently skipping payment or crashing on a missing total.
    if (priceUnit === "hour") {
      return {
        status: "error",
        message: "Online payment isn't available for hourly-priced listings yet.",
      };
    }

    const days = dayCount(booking.start_date, booking.end_date);
    const estimate = estimatePrice(priceAmount, priceUnit, days);
    if (estimate.kind === "hourly_no_total") {
      return {
        status: "error",
        message: "Online payment isn't available for hourly-priced listings yet.",
      };
    }

    const amounts = computeCheckoutAmounts(estimate.total);
    const stripe = getStripe();
    const service = createServiceClient();

    // Idempotency guard (spec §6.2) — reuses the service-role client for
    // this select too since `payments` has no `authenticated`-role select
    // RLS gap to worry about either way, and the rest of this function's
    // writes already need it.
    const { data: existingPayment, error: existingPaymentError } = await service
      .from("payments")
      .select(
        "id, status, stripe_checkout_session_id, amount_rental_cents, amount_fee_cents, amount_hst_cents, amount_total_cents",
      )
      .eq("booking_id", bookingId)
      .maybeSingle();

    if (existingPaymentError) {
      console.error("createCheckoutSession: select failed", existingPaymentError);
      return { status: "error", message: "Could not start checkout. Please try again." };
    }

    if (existingPayment?.status === "succeeded" || existingPayment?.status === "transferred") {
      // `transferred` (payments-spec-phase4.md — a payout can now release
      // before end_date, via confirmPickup) must be treated the same as
      // `succeeded` here, or a renter could call this action on an
      // already-paid-and-paid-out booking, overwrite the payment row back
      // to `pending`, and then use that to slip past cancelBooking's
      // `transferred`-blocks-cancellation guard for a free cancellation
      // after the owner was already paid (code review finding).
      return { status: "error", message: "This booking is already paid." };
    }

    if (existingPayment?.status === "pending" && existingPayment.stripe_checkout_session_id) {
      const existingSession = await stripe.checkout.sessions.retrieve(
        existingPayment.stripe_checkout_session_id,
      );
      if (existingSession.status !== "expired" && existingSession.url) {
        return { status: "success", url: existingSession.url };
      }
    }

    const bookingsMineUrl = await getBookingsMineUrl();

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      success_url: bookingsMineUrl,
      cancel_url: bookingsMineUrl,
      customer_email: user.email,
      // Explicit `card`-only, rather than leaving this unset (which turns on
      // Stripe's full "automatic" payment-method list — Link, Klarna,
      // Affirm, WeChat Pay, etc). Nothing in the spec discusses or has
      // evaluated buy-now-pay-later settlement/chargeback risk or Link's
      // separate save-info flow for this product; the spec's own worked
      // example is a card payment throughout. Narrowing to `card` keeps this
      // phase's actual scope (and the real Stripe test-mode verification
      // below) matching what was actually specified and reviewed.
      allowed_payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "cad",
            unit_amount: amounts.amount_rental_cents,
            product_data: { name: `Rental: ${listing.title}` },
          },
          quantity: 1,
        },
        {
          price_data: {
            currency: "cad",
            unit_amount: amounts.amount_fee_cents,
            product_data: { name: "Service fee" },
          },
          quantity: 1,
        },
        {
          price_data: {
            currency: "cad",
            unit_amount: amounts.amount_hst_cents,
            product_data: { name: "HST" },
          },
          quantity: 1,
        },
      ],
      metadata: { booking_id: bookingId },
    });

    const paymentRow = {
      booking_id: bookingId,
      stripe_checkout_session_id: session.id,
      // A brand-new session is never already-paid, so the payment_intent
      // id (not yet known) is left null here regardless of whether this is
      // a fresh row or replacing an expired one — the webhook fills it in
      // once the session actually completes.
      stripe_payment_intent_id: null,
      amount_rental_cents: amounts.amount_rental_cents,
      amount_fee_cents: amounts.amount_fee_cents,
      amount_hst_cents: amounts.amount_hst_cents,
      amount_total_cents: amounts.amount_total_cents,
      status: "pending",
    };

    const { error: upsertError } = existingPayment
      ? await service.from("payments").update(paymentRow).eq("booking_id", bookingId)
      : await service.from("payments").insert(paymentRow);

    if (upsertError) {
      console.error("createCheckoutSession: upsert failed", upsertError);
      return { status: "error", message: "Could not start checkout. Please try again." };
    }

    if (!session.url) {
      return { status: "error", message: "Could not start checkout. Please try again." };
    }

    return { status: "success", url: session.url };
  } catch (err) {
    console.error("createCheckoutSession: unexpected error", err);
    return { status: "error", message: "Could not start checkout. Please try again." };
  }
}
