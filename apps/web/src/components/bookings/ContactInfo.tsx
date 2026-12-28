/**
 * Contact reveal on an `approved` booking row (spec §3.5/§11, visual uplift
 * per booking-approval-followup-spec.md §B) — a plain presentational
 * component, safe to render from a server component since it has no
 * interactivity of its own.
 */
export default function ContactInfo({
  fullName,
  phone,
  isPaid = false,
}: {
  fullName: string | null;
  phone: string | null;
  // payments-spec-phase2.md: a `succeeded` payments row means this booking
  // was already paid online — "arrange payment directly" would otherwise
  // contradict that and confuse both parties. Defaults to false for hourly
  // listings (no checkout flow this phase, so payment is still arranged
  // directly) and any other caller that hasn't looked up payment status.
  isPaid?: boolean;
}) {
  const name = fullName || "the other party";

  return (
    <div className="mt-2 rounded-2xl bg-gradient-to-r from-success/10 to-transparent px-3 py-2">
      <p className="text-sm font-semibold text-success-foreground">You&apos;re approved!</p>
      {phone ? (
        <p className="text-sm text-success-foreground">
          Contact: {name}, {phone}
        </p>
      ) : (
        <p className="text-sm text-success-foreground">
          No phone number on file — contact via {name}&apos;s profile.
        </p>
      )}
      <p className="text-xs text-success-foreground">
        {isPaid ? "Arrange pickup." : "Arrange pickup and payment directly."}
      </p>
    </div>
  );
}
