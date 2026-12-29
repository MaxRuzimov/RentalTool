"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import Spinner from "@/components/ui/Spinner";
import { updateProfile, type ProfileFormState } from "./actions";

// Defined here (not exported from actions.ts) because a "use server" module
// may only export async functions — a plain const value export silently
// breaks the whole module at runtime (not caught by lint/tsc).
const initialProfileFormState: ProfileFormState = { status: "idle" };

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="mt-2 flex h-11 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-all duration-200 hover:brightness-110 active:scale-[0.97] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {pending && <Spinner className="mr-2 h-4 w-4" />}
      {pending ? "Saving…" : "Save changes"}
    </button>
  );
}

export default function ProfileForm({
  email,
  fullName,
  avatarUrl,
  phone,
  city,
  justConfirmed,
}: {
  email: string;
  fullName: string;
  avatarUrl: string;
  phone: string;
  city: string;
  justConfirmed?: boolean;
}) {
  const [state, formAction] = useActionState(updateProfile, initialProfileFormState);

  // Tracked locally (rather than left fully uncontrolled) only so the
  // optional avatar preview below can follow what the user is typing.
  const [avatarUrlValue, setAvatarUrlValue] = useState(avatarUrl);
  const [avatarBroken, setAvatarBroken] = useState(false);

  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-gradient-to-br from-primary/15 via-surface-muted to-accent/10 px-4 py-16">
      <div className="pointer-events-none absolute -top-16 -left-16 h-64 w-64 rounded-full bg-primary/20 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-16 -right-16 h-64 w-64 rounded-full bg-accent/20 blur-3xl" aria-hidden="true" />

      <div className="relative w-full max-w-md rounded-[1.75rem] bg-surface/80 p-8 backdrop-blur-md shadow-[0_1px_3px_rgba(0,0,0,0.06),0_8px_24px_-4px_rgba(0,0,0,0.08)]">
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Your profile</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Signed in as {email}</p>

        {justConfirmed && (
          <p className="mt-6 rounded-2xl bg-success-bg px-4 py-3 text-sm text-success-foreground">
            Email confirmed — you&apos;re all set. Feel free to fill in the rest of your profile
            below.
          </p>
        )}

        <form action={formAction} className="mt-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="full_name" className="text-sm font-medium text-foreground">
              Full name
            </label>
            <input
              id="full_name"
              name="full_name"
              type="text"
              maxLength={100}
              defaultValue={fullName}
              placeholder="Your full name"
              className="w-full rounded-2xl border border-line bg-surface/60 backdrop-blur-sm px-4 py-2.5 text-sm text-foreground placeholder:text-zinc-400 outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 dark:placeholder:text-zinc-500"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="avatar_url" className="text-sm font-medium text-foreground">
              Avatar URL
            </label>
            <input
              id="avatar_url"
              name="avatar_url"
              type="url"
              maxLength={2000}
              value={avatarUrlValue}
              onChange={(e) => {
                setAvatarUrlValue(e.target.value);
                setAvatarBroken(false);
              }}
              placeholder="https://…"
              className="w-full rounded-2xl border border-line bg-surface/60 backdrop-blur-sm px-4 py-2.5 text-sm text-foreground placeholder:text-zinc-400 outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 dark:placeholder:text-zinc-500"
            />
            {avatarUrlValue && !avatarBroken && (
              // Arbitrary external URL entered by the user; next/image would
              // require an upfront remote-pattern allowlist we don't have for
              // M2, so a plain <img> is used instead.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrlValue}
                alt=""
                onError={() => setAvatarBroken(true)}
                className="mt-1 h-16 w-16 rounded-full object-cover ring-2 ring-background"
              />
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="phone" className="text-sm font-medium text-foreground">
              Phone
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              maxLength={30}
              defaultValue={phone}
              placeholder="(647) 555-0100"
              className="w-full rounded-2xl border border-line bg-surface/60 backdrop-blur-sm px-4 py-2.5 text-sm text-foreground placeholder:text-zinc-400 outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 dark:placeholder:text-zinc-500"
            />
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Only visible to you for now.</p>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="city" className="text-sm font-medium text-foreground">
              City
            </label>
            <input
              id="city"
              name="city"
              type="text"
              maxLength={100}
              defaultValue={city}
              placeholder="e.g. Toronto"
              className="w-full rounded-2xl border border-line bg-surface/60 backdrop-blur-sm px-4 py-2.5 text-sm text-foreground placeholder:text-zinc-400 outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 dark:placeholder:text-zinc-500"
            />
          </div>

          {state.status === "error" && (
            <p className="rounded-2xl bg-danger-bg px-4 py-3 text-sm text-danger-foreground">{state.message}</p>
          )}
          {state.status === "success" && (
            <p className="rounded-2xl bg-success-bg px-4 py-3 text-sm text-success-foreground">{state.message}</p>
          )}

          <SaveButton />
        </form>

        {/* Payments Phase 1 (docs/design/payments-spec.md §3.2): an
            owner-only settings surface, deliberately not promoted to the
            main header nav — just linked from here, same as the rest of
            this page's account-management actions. */}
        <Link
          href="/profile/payouts"
          className="mt-6 flex items-center justify-between rounded-2xl border border-line bg-surface/60 px-4 py-3 text-sm font-medium text-foreground backdrop-blur-sm transition-colors hover:bg-surface-muted"
        >
          Payouts
          <ArrowRight className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
        </Link>

        {/* Account-deletion spec (docs/design/account-deletion-spec.md, "Web
            UI"): a linked sub-page (same precedent as Payouts above), not
            inlined here — the confirmation flow needs enough room for a
            plain-language summary + type-to-confirm gate that doesn't belong
            crammed into this card. */}
        <Link
          href="/profile/delete"
          className="mt-3 flex items-center justify-between rounded-2xl border border-danger/30 bg-danger-bg/40 px-4 py-3 text-sm font-medium text-danger-foreground backdrop-blur-sm transition-colors hover:bg-danger-bg/70"
        >
          Delete account
          <ArrowRight className="h-4 w-4 text-danger-foreground" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
