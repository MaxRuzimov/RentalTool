import Link from "next/link";
import { CalendarCheck, Heart, LayoutGrid, LogIn, Menu, Search, User, Wrench } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { logout } from "@/lib/auth/actions";
import { todayISODate } from "@/lib/bookings/pricing";
import { NAV_ICON_CLASS, NAV_LINK_CLASS } from "./navLinkStyles";
import LogoutButton from "./LogoutButton";
import MessagesNavLink from "./messages/MessagesNavLink";

/**
 * Site header / nav (spec §1). Server Component so auth state is read from
 * the Supabase server client / cookies and rendered on first paint — no
 * logged-out flash.
 */
export default async function Header() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let fullName: string | null = null;
  let pendingRequestCount = 0;
  let approvedUpcomingCount = 0;
  let unreadMessageCount = 0;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();
    fullName = profile?.full_name ?? null;

    // Count of pending requests on listings this user owns — same
    // `listings!inner` + `.eq("listings.owner_id", ...)` scoping pattern as
    // /bookings/owner-requests's own query, `head: true` so only the count
    // is returned (no row data needed for a badge number).
    const { count } = await supabase
      .from("bookings")
      .select("id, listings!inner(owner_id)", { count: "exact", head: true })
      .eq("status", "pending")
      .eq("listings.owner_id", user.id);
    pendingRequestCount = count ?? 0;

    // Renter-side symmetry (booking-approval-followup-spec.md §A): count of
    // this user's own approved bookings that haven't ended yet. No join to
    // `listings` needed — unlike the owner query above, `renter_id` lives
    // directly on `bookings`. `today` must come from `todayISODate()`
    // (America/Toronto), never a raw `Date`/`toISOString()` comparison.
    const { count: approvedCount } = await supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("renter_id", user.id)
      .eq("status", "approved")
      .gte("end_date", todayISODate());
    approvedUpcomingCount = approvedCount ?? 0;

    // M20 (chat-spec §2.4/§5): total unread message count, summed from the
    // same `my_conversation_unread_counts()` result set `/messages` keys its
    // own per-row badges off — one source of truth, not two separately
    // maintained counts. Computed fresh per request/navigation, same as
    // `pendingRequestCount` above — but unlike that count, this one is
    // handed to `MessagesNavLink` (a Client Component) as a starting value
    // that then gets live-updated via Realtime, since "no signal until the
    // next navigation" turned out to be a real bug for chat specifically
    // (see MessagesNavLink's own comment).
    const { data: unreadRows } = await supabase.rpc("my_conversation_unread_counts");
    unreadMessageCount = (unreadRows ?? []).reduce(
      (sum: number, row: { unread_count: number }) => sum + Number(row.unread_count),
      0,
    );
  }

  return (
    <header className="sticky top-0 z-10 flex items-center justify-between gap-x-3 border-b border-line bg-background/70 px-4 py-4 backdrop-blur-md sm:px-6 relative">
      <Link
        href="/"
        className="flex items-center gap-2 rounded-sm font-display text-base font-bold tracking-tight text-accent transition-colors hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary ring-2 ring-background">
          <Wrench className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </span>
        RentalTool
      </Link>

      <input type="checkbox" id="nav-toggle" className="peer hidden" />
      <label
        htmlFor="nav-toggle"
        aria-label="Toggle menu"
        className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line text-zinc-600 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:hidden dark:text-zinc-300"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </label>

      <nav className="absolute inset-x-4 top-[calc(100%+0.5rem)] hidden flex-col gap-1 rounded-[1.75rem] bg-surface/95 p-3 text-sm font-medium shadow-[0_8px_24px_-4px_rgba(0,0,0,0.16)] backdrop-blur-md peer-checked:flex sm:static sm:inset-auto sm:flex sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-x-4 sm:gap-y-2 sm:rounded-none sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none">
        <Link href="/listings" className={NAV_LINK_CLASS}>
          <Search className={NAV_ICON_CLASS} aria-hidden="true" />
          <span>Browse listings</span>
        </Link>
        {user ? (
          <>
            <Link href="/listings/mine" className={NAV_LINK_CLASS}>
              <LayoutGrid className={NAV_ICON_CLASS} aria-hidden="true" />
              <span>My listings</span>
            </Link>
            <Link href="/favorites" className={NAV_LINK_CLASS}>
              <Heart className={NAV_ICON_CLASS} aria-hidden="true" />
              <span>Saved</span>
            </Link>
            <Link href="/bookings/mine" className={`relative ${NAV_LINK_CLASS}`}>
              <CalendarCheck className={NAV_ICON_CLASS} aria-hidden="true" />
              <span>Bookings</span>
              {pendingRequestCount > 0 && (
                <span
                  className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground ring-2 ring-background sm:ml-1"
                  aria-label={`${pendingRequestCount} pending booking request${pendingRequestCount === 1 ? "" : "s"}`}
                >
                  {pendingRequestCount > 99 ? "99+" : pendingRequestCount}
                </span>
              )}
              {/* Distinct green pill, separate from the primary pending-pill
                  above (spec §A.2/§A.4) — "approved, nothing to act on"
                  shouldn't share the "action needed" color, and both pills
                  can render at once since a user can be both owner and
                  renter. */}
              {approvedUpcomingCount > 0 && (
                <span
                  className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-success-bg px-1.5 text-xs font-semibold text-success-foreground ring-2 ring-background sm:ml-1"
                  aria-label={`${approvedUpcomingCount} active upcoming approved booking${approvedUpcomingCount === 1 ? "" : "s"}`}
                >
                  {approvedUpcomingCount > 99 ? "99+" : approvedUpcomingCount}
                </span>
              )}
            </Link>
            <MessagesNavLink currentUserId={user.id} initialUnreadCount={unreadMessageCount} />
            <Link href="/profile" className={NAV_LINK_CLASS}>
              <User className={NAV_ICON_CLASS} aria-hidden="true" />
              <span className="min-w-0 truncate sm:max-w-[10rem]">{fullName || "Account"}</span>
            </Link>
            <div className="mt-1 border-t border-line pt-2 sm:contents sm:border-t-0 sm:pt-0">
              <form action={logout} className="sm:contents">
                <LogoutButton className="w-full justify-center sm:w-auto" />
              </form>
            </div>
          </>
        ) : (
          <>
            <Link href="/login" className={NAV_LINK_CLASS}>
              <LogIn className={NAV_ICON_CLASS} aria-hidden="true" />
              <span>Log in</span>
            </Link>
            <Link
              href="/signup"
              className="flex h-9 items-center justify-center rounded-full bg-primary px-4 text-primary-foreground transition-all duration-200 hover:brightness-110 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Sign up
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
