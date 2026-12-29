import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

// Account-deletion spec (docs/design/account-deletion-spec.md, "Web UI"):
// `/profile/delete`'s DeleteAccountForm redirects here with `?accountDeleted=1`
// on success — same "server-driven confirmation banner via a search param"
// shape as /profile's `justConfirmed`.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ accountDeleted?: string }>;
}) {
  const { accountDeleted } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-gradient-to-br from-primary/15 via-surface-muted to-accent/10 px-4 py-16">
      <div className="pointer-events-none absolute -top-16 -left-16 h-64 w-64 rounded-full bg-primary/20 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-16 -right-16 h-64 w-64 rounded-full bg-accent/20 blur-3xl" aria-hidden="true" />

      <div className="relative flex w-full max-w-2xl flex-col items-center gap-3 rounded-[1.75rem] bg-surface/80 p-8 text-center backdrop-blur-md shadow-[0_1px_3px_rgba(0,0,0,0.06),0_8px_24px_-4px_rgba(0,0,0,0.08)] sm:p-12">
        {accountDeleted && (
          <p className="w-full rounded-2xl bg-success-bg px-4 py-3 text-sm text-success-foreground">
            Your account has been deleted. We&apos;re sorry to see you go.
          </p>
        )}

        <h1 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          Rent the tool you need, from someone nearby.
        </h1>
        <p className="max-w-md text-lg text-zinc-600 dark:text-zinc-400">
          Browse tools listed by people in the GTA, or list your own gear to earn
          a little extra when you&apos;re not using it.
        </p>
        <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          {user ? (
            <>
              <Link
                href="/listings/new"
                className="flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground transition-all duration-200 hover:brightness-110 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                List a tool
              </Link>
              <Link
                href="/listings"
                className="flex h-11 items-center justify-center rounded-full border border-line bg-surface/70 backdrop-blur-md px-6 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Browse listings
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/signup"
                className="flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground transition-all duration-200 hover:brightness-110 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Get started
              </Link>
              <Link
                href="/listings"
                className="flex h-11 items-center justify-center rounded-full border border-line bg-surface/70 backdrop-blur-md px-6 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Browse listings
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
