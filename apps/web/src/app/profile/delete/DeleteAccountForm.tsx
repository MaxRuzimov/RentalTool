"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteAccount } from "@/app/profile/actions";

const CONFIRM_WORD = "DELETE";

/**
 * Account-deletion spec (docs/design/account-deletion-spec.md, "Web UI") —
 * "Danger zone" sub-page, linked from /profile (same precedent as the
 * /profile/payouts sub-route). A plain-language summary of what happens,
 * then a type-to-confirm gate (the submit button only enables once the user
 * has typed `DELETE` exactly) before calling the `deleteAccount` Server
 * Action — proportional friction for a one-way, irreversible action, same
 * reasoning as MyListingCard's `confirm()` dialog but stronger (this can't
 * be dismissed by one accidental click).
 *
 * On success: `deleteAccount` has already signed the session out
 * server-side, so this just navigates to `/` with a confirmation message
 * (the redirect happens here, not inside the action, since the action's own
 * return value is also needed to report an error on the blocked/failure
 * path — same "don't call redirect() inside a function other code also
 * wants a return value from" shape used elsewhere in this codebase, e.g.
 * deleteListing's caller).
 */
export default function DeleteAccountForm() {
  const router = useRouter();
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canSubmit = confirmText === CONFIRM_WORD && !isPending;

  function handleSubmit() {
    if (!canSubmit) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteAccount();
      if (result.status === "success") {
        router.push("/?accountDeleted=1");
        return;
      }
      setError(result.message ?? "Could not delete your account. Please try again.");
    });
  }

  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-gradient-to-br from-primary/15 via-surface-muted to-accent/10 px-4 py-16">
      <div className="pointer-events-none absolute -top-16 -left-16 h-64 w-64 rounded-full bg-primary/20 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-16 -right-16 h-64 w-64 rounded-full bg-accent/20 blur-3xl" aria-hidden="true" />

      <div className="relative w-full max-w-md rounded-[1.75rem] bg-surface/80 p-8 backdrop-blur-md shadow-[0_1px_3px_rgba(0,0,0,0.06),0_8px_24px_-4px_rgba(0,0,0,0.08)]">
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Delete account
        </h1>

        <div className="mt-6 flex flex-col gap-3 text-sm leading-relaxed text-foreground">
          <p>Deleting your account will:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Remove your name, photo, phone number, and city from your profile.</li>
            <li>Delete every tool you&apos;ve listed.</li>
            <li>Sign you out, immediately and permanently — you won&apos;t be able to log back in.</li>
          </ul>
          <p>
            Past bookings, payments, and reviews are kept on file for legal and tax reasons, but
            will no longer show your name to anyone.
          </p>
          <p className="rounded-2xl bg-warning-bg px-4 py-3 text-sm text-warning-foreground">
            If you have any active or unpaid bookings (as a renter or as an owner), you&apos;ll
            need to resolve them first — let the rental finish, or cancel it — before you can
            delete your account.
          </p>
          <p className="font-medium">This cannot be undone.</p>
        </div>

        <div className="mt-6 flex flex-col gap-1">
          <label htmlFor="confirm_delete" className="text-sm font-medium text-foreground">
            Type <span className="font-mono font-semibold">{CONFIRM_WORD}</span> to confirm
          </label>
          <input
            id="confirm_delete"
            name="confirm_delete"
            type="text"
            autoComplete="off"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={CONFIRM_WORD}
            className="w-full rounded-2xl border border-line bg-surface/60 backdrop-blur-sm px-4 py-2.5 text-sm text-foreground placeholder:text-zinc-400 outline-none focus-visible:border-danger focus-visible:ring-2 focus-visible:ring-danger/20 dark:placeholder:text-zinc-500"
          />
        </div>

        {error && (
          <p className="mt-4 rounded-2xl bg-danger-bg px-4 py-3 text-sm text-danger-foreground">{error}</p>
        )}

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="mt-4 flex h-11 w-full items-center justify-center rounded-full bg-danger px-5 text-sm font-medium text-white transition-all duration-200 hover:brightness-110 active:scale-[0.97] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {isPending ? "Deleting…" : "Permanently delete my account"}
        </button>
      </div>
    </div>
  );
}
