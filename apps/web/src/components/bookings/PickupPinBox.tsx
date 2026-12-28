/**
 * Renter-side pickup-PIN reveal (payments-spec-phase4.md §5) — a plain
 * presentational component, safe to render from a Server Component since it
 * has no interactivity of its own (same convention as `ContactInfo`). Only
 * ever rendered with a real pin: the page itself decides whether to call
 * `booking_pickup_pin()` at all and only passes this component a non-null
 * result (same "absence is just absence" posture as every other optional
 * slot on `/bookings/mine`).
 */
export default function PickupPinBox({ pin, ownerName }: { pin: string; ownerName: string | null }) {
  const name = ownerName || "the owner";

  return (
    <div className="mt-2 rounded-2xl bg-gradient-to-r from-accent/10 to-transparent px-3 py-2">
      <p className="text-sm font-semibold text-foreground">
        Your pickup PIN: <span className="font-mono tracking-widest">{pin}</span>
      </p>
      <p className="text-xs text-foreground">
        Give this to {name} once you&apos;ve checked the tool over.
      </p>
    </div>
  );
}
