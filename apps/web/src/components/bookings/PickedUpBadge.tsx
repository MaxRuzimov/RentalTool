/**
 * Read-only "Picked up" pill (payments-spec-phase4.md §5) — shown on both
 * `/bookings/mine` and `/bookings/owner-requests` once a booking's payment
 * is `transferred` (the PIN was confirmed, or Phase 3's daily cron released
 * it as the fallback). Same minimal pill convention as `PaymentBadge`/
 * `StatusBadge`; no PIN/form needed anymore at that point, so this fully
 * replaces `PickupPinBox`/`ConfirmPickupForm` in their respective slots.
 */
export default function PickedUpBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-success-bg px-2.5 py-0.5 text-xs font-medium text-success-foreground">
      Picked up ✓
    </span>
  );
}
