"use client";

import { useState, useTransition } from "react";
import Spinner from "@/components/ui/Spinner";
import { createCheckoutSession } from "@/lib/payments/checkout";

/**
 * "Pay now" / "Resume payment" button on an approved, unpaid booking row
 * (spec docs/design/payments-spec-phase2.md §6.3). Calls the Server Action
 * for a Checkout Session URL, then navigates the browser there directly
 * (`window.location.href`) since the destination is Stripe's own hosted
 * Checkout domain, not a route inside this app — same pattern as
 * `PayoutsSetupButton`.
 *
 * `pending` (a Checkout Session already exists but hasn't completed) still
 * renders a clickable button, not a dead-end label: `createCheckoutSession`
 * itself reuses that session if it hasn't expired, or transparently starts
 * a fresh one if it has — so "Resume payment" is always actionable, never
 * stuck.
 */
export default function PayNowButton({
  bookingId,
  hasPendingSession,
}: {
  bookingId: string;
  hasPendingSession: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleClick() {
    setError(null);
    startTransition(async () => {
      const result = await createCheckoutSession(bookingId);
      if (result.status === "success") {
        window.location.href = result.url;
        return;
      }
      if (result.status === "error") {
        setError(result.message);
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        className="flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-all duration-200 hover:brightness-110 active:scale-[0.97] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {isPending && <Spinner className="mr-2 h-4 w-4" />}
        {isPending ? "Redirecting…" : hasPendingSession ? "Resume payment" : "Pay now"}
      </button>
      {error && <p className="max-w-xs text-right text-xs text-danger">{error}</p>}
    </div>
  );
}
