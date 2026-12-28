/**
 * Read-only "Paid" / "Awaiting payment" pill for the owner's own visibility
 * on `/bookings/owner-requests` (spec docs/design/payments-spec-phase2.md
 * §6.3) — no action button, the owner can't pay on the renter's behalf.
 * Same minimal pill convention as `StatusBadge`.
 */
export default function PaymentBadge({ paid }: { paid: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
        paid ? "bg-success-bg text-success-foreground" : "bg-warning-bg text-warning-foreground"
      }`}
    >
      {paid ? "Paid" : "Awaiting payment"}
    </span>
  );
}
