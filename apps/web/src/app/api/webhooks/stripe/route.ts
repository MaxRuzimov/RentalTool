import { randomInt } from "node:crypto";
import type Stripe from "stripe";
import { getStripe } from "@/lib/payments/stripe";
import { createServiceClient } from "@/lib/supabase/service";

// Stripe calls this directly over HTTP with its own signature header, not
// through the app's own session — this is a Route Handler, not a Server
// Action (spec §7). Needs the Node.js runtime (not Edge) so the Stripe SDK
// and raw-body signature verification below both work as documented.
export const runtime = "nodejs";

/**
 * Verifies the raw request body against `STRIPE_WEBHOOK_SECRET` — the only
 * authentication this endpoint has or needs. Reads `request.text()` (the
 * raw body), never Next.js's parsed JSON — `stripe.webhooks.constructEvent`
 * recomputes the signature over the exact bytes Stripe sent, and a
 * re-serialized JSON body would not match it (a well-documented gotcha with
 * Next.js Route Handlers + Stripe webhooks specifically, called out in spec
 * §7 — handled correctly here the first time rather than discovered via a
 * failing signature check).
 */
export async function POST(request: Request): Promise<Response> {
  const signature = request.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature || !webhookSecret) {
    console.error("stripe webhook: missing signature header or STRIPE_WEBHOOK_SECRET");
    return new Response("Webhook not configured", { status: 400 });
  }

  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error("stripe webhook: signature verification failed", err);
    return new Response("Invalid signature", { status: 400 });
  }

  const supabase = createServiceClient();

  try {
    // Only these two events are handled this phase (spec §7). Anything
    // else: 200 OK with no action — Stripe's own "acknowledge what you
    // don't handle" guidance, never 4xx/5xx an event simply not acted on,
    // which would just cause Stripe to keep retrying it.
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const paymentIntentId =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : (session.payment_intent?.id ?? null);

      // Charge id (payments-spec-phase3.md §4), needed later for the
      // payout job's `Transfer`'s `source_transaction`. The webhook event
      // payload only carries the payment_intent *id*, not its charge — a
      // second small retrieve call reads `latest_charge` rather than
      // expanding the event itself (Stripe webhook payloads can't be
      // expanded after the fact). Best-effort: if this lookup fails, log
      // and continue with a null charge id — spec §4's documented fallback
      // (a plain Transfer without source_transaction) covers that gap, and
      // a hiccup here must never block marking the payment `succeeded`,
      // which is this event's primary job.
      let chargeId: string | null = null;
      if (paymentIntentId) {
        try {
          const paymentIntent = await getStripe().paymentIntents.retrieve(paymentIntentId);
          chargeId =
            typeof paymentIntent.latest_charge === "string"
              ? paymentIntent.latest_charge
              : (paymentIntent.latest_charge?.id ?? null);
        } catch (err) {
          console.error("stripe webhook: failed to retrieve charge id for payment_intent", err);
        }
      }

      // Idempotency (spec §7): Stripe redelivers events; re-processing an
      // already-`succeeded` row as `succeeded` again is a safe no-op — this
      // unconditional set is itself idempotent (same values written twice),
      // so no extra "already succeeded, skip" branch is needed.
      const { error } = await supabase
        .from("payments")
        .update({
          status: "succeeded",
          stripe_payment_intent_id: paymentIntentId,
          stripe_charge_id: chargeId,
        })
        .eq("stripe_checkout_session_id", session.id);

      if (error) {
        console.error("stripe webhook: failed to mark payment succeeded", error);
        return new Response("Database error", { status: 500 });
      }

      // Pickup-PIN generation (payments-spec-phase4.md §3) — additive to the
      // payments update above. `session.metadata.booking_id` is set by
      // createCheckoutSession itself, so it's trusted the same way the
      // `stripe_checkout_session_id` lookup above already is.
      const bookingId = session.metadata?.booking_id ?? null;
      if (bookingId) {
        const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
        // booking_id is the primary key, so a redelivered webhook event
        // (Stripe retries) must not regenerate/overwrite a pin the renter
        // may have already read and relayed to the owner. A plain `.insert`
        // would throw a unique-violation on that conflict instead of
        // no-opping, so this uses `.upsert(..., { ignoreDuplicates: true })`
        // to get the same "no-op on conflict" idempotency posture as the
        // payments update above.
        const { error: pinError } = await supabase
          .from("booking_pickup_pins")
          .upsert({ booking_id: bookingId, pin }, { onConflict: "booking_id", ignoreDuplicates: true });

        if (pinError) {
          // Must never block marking the payment succeeded — log and
          // continue. A missing pin here is recoverable the same way a
          // missing charge id is (manual follow-up), not worth failing the
          // whole webhook over.
          console.error("stripe webhook: failed to create pickup pin", bookingId, pinError);
        }
      } else {
        console.error("stripe webhook: checkout session missing booking_id metadata", session.id);
      }
    } else if (event.type === "checkout.session.expired") {
      const session = event.data.object as Stripe.Checkout.Session;

      // Do NOT touch bookings.status here (spec §7) — an expired, unpaid
      // Checkout Session leaves the booking `approved` with no successful
      // payment, same "owner can cancel a stale approved booking" existing
      // path as today, not a new auto-cancel mechanism this phase.
      // Also don't downgrade an already-`succeeded` row: a redelivered
      // `expired` event for a session that later completed shouldn't ever
      // be possible per Stripe's own lifecycle, but this guard keeps the
      // handler safe regardless of delivery order.
      const { error } = await supabase
        .from("payments")
        .update({ status: "expired" })
        .eq("stripe_checkout_session_id", session.id)
        .neq("status", "succeeded");

      if (error) {
        console.error("stripe webhook: failed to mark payment expired", error);
        return new Response("Database error", { status: 500 });
      }
    }

    return new Response("ok", { status: 200 });
  } catch (err) {
    console.error("stripe webhook: unexpected error", err);
    return new Response("Internal error", { status: 500 });
  }
}
