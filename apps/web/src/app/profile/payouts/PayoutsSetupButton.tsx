"use client";

import { useState, useTransition } from "react";
import Spinner from "@/components/ui/Spinner";
import { createStripeConnectOnboardingLink } from "@/lib/payments/actions";

/**
 * Kicks off (or resumes) Stripe Connect Express onboarding: calls the
 * Server Action for an Account Link URL, then navigates the browser there
 * directly (`window.location.href`) since the destination is Stripe's own
 * hosted domain, not a route inside this app — `next/navigation`'s
 * `redirect()` is for internal routes and isn't used for this.
 */
export default function PayoutsSetupButton({
  label,
  className = "",
}: {
  label: string;
  className?: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleClick() {
    setError(null);
    startTransition(async () => {
      const result = await createStripeConnectOnboardingLink();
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
    <div className={className}>
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        className="flex h-11 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-all duration-200 hover:brightness-110 active:scale-[0.97] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {isPending && <Spinner className="mr-2 h-4 w-4" />}
        {isPending ? "Redirecting…" : label}
      </button>
      {error && (
        <p className="mt-3 rounded-2xl bg-danger-bg px-4 py-3 text-sm text-danger-foreground">
          {error}
        </p>
      )}
    </div>
  );
}
