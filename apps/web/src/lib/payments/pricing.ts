/**
 * Checkout fee calculation (spec docs/design/payments-spec-phase2.md §4,
 * §1's business-decision table). `rentalTotal` is the existing
 * `estimatePrice()` (apps/web/src/lib/bookings/pricing.ts) total, computed
 * server-side against the booking's stored start/end dates and the
 * listing's *current* price — same source of truth `RequestToRentForm`
 * already uses for the on-page estimate, just read server-side instead of
 * client-side here.
 *
 * All amounts are in cents (Stripe's own convention) to avoid float
 * rounding entirely, snapshotted once at Checkout Session creation time —
 * never re-derived later (a listing's price can change after a historical
 * booking, payments-plan.md §4.1).
 */
export function computeCheckoutAmounts(rentalTotal: number) {
  const amount_rental_cents = Math.round(rentalTotal * 100);
  const amount_fee_cents = Math.round(amount_rental_cents * 0.12);
  const amount_hst_cents = Math.round(amount_fee_cents * 0.13);
  const amount_total_cents = amount_rental_cents + amount_fee_cents + amount_hst_cents;
  return { amount_rental_cents, amount_fee_cents, amount_hst_cents, amount_total_cents };
}
