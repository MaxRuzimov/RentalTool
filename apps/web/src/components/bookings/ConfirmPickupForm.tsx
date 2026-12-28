"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Spinner from "@/components/ui/Spinner";
import { confirmPickup } from "@/app/bookings/actions";

/**
 * Owner-side pickup-PIN entry (payments-spec-phase4.md §5): a 6-digit text
 * input + submit button, `useTransition`-driven exactly like `PayNowButton`,
 * with an inline error slot for "incorrect"/"too many attempts". On success,
 * `router.refresh()` re-renders the page (same pattern as
 * `CancelBookingButton`/`ApproveDeclineButtons`) — the server re-evaluates
 * `payments.status` and this slot becomes `PickedUpBadge` instead, so no
 * local "confirmed" state is needed here.
 */
export default function ConfirmPickupForm({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const result = await confirmPickup(bookingId, pin);
        if (result.status === "error") {
          setError(result.message ?? "Could not confirm pickup. Please try again.");
          return;
        }
        setPin("");
        router.refresh();
      } catch (err) {
        console.error("ConfirmPickupForm confirm failed", err);
        setError("Could not confirm pickup. Please try again.");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="PIN"
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
          disabled={isPending}
          maxLength={6}
          className="h-10 w-20 rounded-full border border-solid border-zinc-300 bg-surface px-3 text-center text-sm tracking-widest text-foreground disabled:opacity-50 dark:border-zinc-700"
        />
        <button
          type="submit"
          disabled={isPending || pin.length !== 6}
          className="flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-all duration-200 hover:brightness-110 active:scale-[0.97] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {isPending && <Spinner className="mr-2 h-4 w-4" />}
          {isPending ? "Confirming…" : "Confirm pickup"}
        </button>
      </div>
      {error && <p className="max-w-xs text-right text-xs text-danger">{error}</p>}
    </form>
  );
}
