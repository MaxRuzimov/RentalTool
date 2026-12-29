# Account deletion — design spec

## Why

Google Play and Apple App Store both now require that an app offering
account creation also let a user delete their account **from inside the
app**, not only by emailing support (flagged as a real submission blocker in
`docs/design/m11-play-store-listing.md` / `m11b-app-store-listing.md`). This
spec covers building that: web + mobile UI, a shared backend deletion flow,
and a small privacy-policy wording update.

## The core constraint (read this first)

An `Explore` audit of every FK referencing `auth.users`/`profiles` found:

- `profiles.id` → `auth.users(id)` **CASCADE**
- `listings.owner_id`, `bookings.renter_id`, `reviews.renter_id`,
  `conversations.{owner_id,renter_id}`, `messages.sender_id`,
  `favorites.user_id` → **CASCADE** from `auth.users`/`profiles`
- `payments.booking_id`, `booking_pickup_pins.booking_id` → **CASCADE** from
  `bookings`
- `stripe_accounts.user_id` → `profiles(id)` **CASCADE**

**Deleting (or letting Postgres cascade-delete) a user's `auth.users` row
silently destroys every payment, booking, and Stripe Connect linkage row
tied to them** — unacceptable, since payment/transaction records need to be
retained for tax/legal/dispute reasons, and a counterparty's own booking
history/reviews/chat shouldn't vanish because the other party deleted their
account.

**Decision: account deletion never deletes or cascades `auth.users` or
`profiles`.** Instead:

1. Anonymize the `profiles` row in place (same `id`, nulled-out personal
   fields) — transparent to every existing RLS policy/function (none of them
   special-case "is this profile complete," they all just join on `id`).
2. Ban the `auth.users` row via Supabase's admin API so the person can never
   log in again.
3. Hard-delete the user's own listings (reusing the existing `deleteListing`
   guard/logic) and their `favorites` rows — both pure app content, no
   financial data.
4. Leave `bookings`, `payments`, `booking_pickup_pins`, `reviews`,
   `messages`, `conversations`, `stripe_accounts` exactly as they are. They
   now point at an anonymized (not deleted) profile id, so nothing is
   orphaned and nothing needs an RLS change.

This mirrors how Uber/Airbnb-style marketplaces handle "delete my account"
and is explicitly what the existing privacy policy already promises
(`apps/web/src/app/privacy/page.tsx` §5: "we remove or anonymize your
personal information other than what we're required to retain").

## Guard: when deletion must be blocked

Reuses the exact blocking predicate `deleteListing` already applies
per-listing (`apps/web/src/app/listings/actions.ts:271-303`), applied
account-wide instead of listing-wide:

```ts
const BLOCKING_BOOKING_STATUSES = new Set(["pending", "approved"]);
const BLOCKING_PAYMENT_STATUSES = new Set([
  "pending", "succeeded", "transferred", "partially_refunded",
]);
```

A booking blocks deletion if its own status is in that set, OR it has a
`payments` row whose status is in that set. Check BOTH:

- every booking where `renter_id = userId` (the user as renter)
- every booking against any listing where `owner_id = userId` (the user as
  owner)

If any blocking booking exists on either side, reject with a clear message
("You have active or unpaid bookings — please resolve them (let the rental
finish, or cancel) before deleting your account.") and do nothing else. No
partial deletion, no auto-cancelling on the user's behalf — same
conservative shape as `deleteListing`.

## Refactor: extract `deleteListingCore`

`deleteListing` (`apps/web/src/app/listings/actions.ts:237-338`) currently
does session-verification, ownership-check, the blocking-booking guard, the
delete, and storage cleanup all inline. Account deletion needs to delete
*every* listing a user owns, after the account-wide guard above has already
confirmed none of them have a blocking booking — so it needs the "guard +
delete + storage cleanup" part, without the session/ownership check (already
known, since the query itself filtered `owner_id = userId`).

Extract that part into a new function, same precedent as `cancelBookingCore`
and `payout.ts`'s `releasePayoutForBooking`:

```ts
// apps/web/src/lib/listings/deleteListingCore.ts
export async function deleteListingCore(
  listingId: string,
): Promise<{ status: "success" | "error"; message?: string }>
```

Body = `deleteListing`'s existing blocking-booking check + delete + storage
cleanup (lines ~259-331), using a service-role client (it has no caller
session). `deleteListing` itself becomes a thin wrapper: verify session,
verify ownership, call `deleteListingCore`, `redirect(...)`. Behavior must
not change for the existing web UI path — verify with the same manual check
used in Batch 1 (delete a listing with no bookings succeeds; delete one with
an active booking is still blocked with the same message).

## New migration: `profiles.deleted_at`

```sql
-- supabase/migrations/00000000000023_profiles_deleted_at.sql
alter table public.profiles
  add column deleted_at timestamptz;
```

Nullable, no default. Set only by the deletion flow below. Not currently
read by any RLS policy — it's a record-keeping/audit column for this phase,
not an enforcement mechanism (enforcement is "can this user even get a
session," handled by the Supabase ban, not by checking this column).

## Shared core: `deleteAccountCore`

New file, same shape as `cancelBookingCore.ts` (plain function taking an
already-authenticated `userId`, service-role client throughout, callable
from both a web Server Action and a mobile-facing bearer-token route):

```ts
// apps/web/src/lib/account/deleteAccountCore.ts
export async function deleteAccountCore(
  userId: string,
): Promise<{ status: "success" | "error"; message?: string }>
```

Steps, in order (stop and return the error at the first failure):

1. Run the account-wide blocking-booking guard above (renter-side +
   owner-side-via-listings). Return its message if blocked.
2. Fetch all listing ids where `owner_id = userId`. Call
   `deleteListingCore(id)` for each. If any fails, stop and return its
   error (don't proceed to anonymize/ban with listings half-deleted).
3. Delete all rows from `favorites` where `user_id = userId`.
4. Update the `profiles` row: `full_name = null, avatar_url = null,
   phone = null, city = null, deleted_at = now()`.
5. Call `supabase.auth.admin.updateUserById(userId, { ban_duration:
   "876000h" })` (Supabase's accepted syntax for an effectively-permanent
   ban — ~100 years) via `createServiceClient()`
   (`apps/web/src/lib/supabase/service.ts` already exposes a service-role
   client; this is the first use of `.auth.admin.*` in this codebase, but
   it's the same service-role trust boundary already used for `payments`
   writes).
6. Return `{ status: "success" }`.

**Known, acceptable limitation to flag, not silently hide:** banning
revokes the ability to get a *new* session, but an access token issued
*before* the ban (e.g. on another device, or a background tab) keeps working
under RLS until it naturally expires (Supabase's default JWT lifetime, ≤1
hour) — Supabase's ban check happens at login/token-refresh, not inside RLS
itself. The session on the device that *requested* deletion is explicitly
signed out as the very next step (below), closing that window immediately
for the common case. Document this limitation in the MILESTONES entry; no
fix needed this round (closing it fully would mean rotating or
denylisting individual JWTs, out of scope).

## Web: Server Action + route handler

`apps/web/src/app/profile/actions.ts` (or wherever `updateProfile` lives) —
add:

```ts
export async function deleteAccount(): Promise<{ status: "success" | "error"; message?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { status: "error", message: "Your session has expired. Please log in again." };

  const result = await deleteAccountCore(user.id);
  if (result.status === "success") {
    await supabase.auth.signOut();
  }
  return result;
}
```

Caller (the UI, below) redirects to `/` after a success result — same
"don't call `redirect()` inside a function other code also wants a return
value from" shape used elsewhere in this codebase, so do the redirect at the
call site, not inside the action.

New Route Handler for mobile, exact mirror of
`apps/web/src/app/api/bookings/[id]/cancel/route.ts`'s bearer-token
verification pattern:

```ts
// apps/web/src/app/api/account/delete/route.ts
export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  // identical bearer-token extraction + authClient.auth.getUser(token)
  // verification as the cancel route, then:
  const result = await deleteAccountCore(user.id);
  return Response.json(result, { status: result.status === "error" ? 400 : 200 });
}
```

## Web UI

Add a "Danger zone" section to `apps/web/src/app/profile/ProfileForm.tsx` (or
a linked `/profile/delete` sub-page if that reads cleaner next to the
existing payouts sub-route) with:

- A clear, plain-language summary of what happens: your profile info is
  removed, your listings are deleted, you'll be signed out and can't log
  back in. Past bookings/payments/reviews are kept for legal/tax reasons but
  no longer show your name.
- If the account-wide guard would block it, say so up front if cheap to
  check (optional — the action's own error message covers this either way).
- A confirmation requirement proportional to irreversibility: a text input
  where the user must type `DELETE` before the submit button enables. This
  is a one-way action — don't make it a single accidental click.
- On success: redirect to `/` with a toast/message confirming deletion.

## Mobile UI

`apps/mobile/app/(tabs)/profile/index.tsx` — add a "Delete account" button
near the existing `handleLogOut`/"Log out" button (same `dangerOutline`
style precedent, line ~195). Tapping it opens a confirmation screen/modal
with the same plain-language summary and "type DELETE to confirm" gate as
web (don't just use a native `Alert.alert` — this needs the same explicit,
can't-be-mis-tapped confirmation web gets).

On confirm, call the new route with a bearer token exactly like mobile's
`cancelBooking` already does:

```ts
const { data: { session } } = await supabase.auth.getSession();
const res = await fetch(`${API_BASE_URL}/api/account/delete`, {
  method: "POST",
  headers: { Authorization: `Bearer ${session?.access_token}` },
});
```

On success: call `supabase.auth.signOut()` locally and navigate to the
signed-out/login stack root.

## UI fallback for anonymized profiles

Anywhere `profiles.full_name` (or `public_profiles.full_name`) is rendered —
reviews, booking counterparty names, chat/conversation headers, listing
owner byline — a `null` value must now render a graceful fallback (e.g.
"Deleted user"), not blank/undefined text or a crash. Grep both apps for
`full_name` rendering and add the fallback wherever it's missing. This is
the one cross-cutting UI check this spec requires beyond the new
delete-account surfaces themselves.

## Privacy policy

`apps/web/src/app/privacy/page.tsx` §4 currently only offers an
email-request path for deletion. Update it to mention the new in-app
self-service option, keeping the email path too (for anyone who can't log
in). Keep §5's existing retention language as-is — it already accurately
describes the anonymize-and-retain approach this spec implements.

## Explicitly out of scope this round

- A "download my data" / data-export feature (not required by Apple/Google's
  account-deletion rule; a separate, optional future item).
- Freeing up the deleted user's email for immediate re-signup (the banned
  `auth.users` row still holds it — acceptable edge case, not a rejection
  risk).
- Any change to how Stripe Connect accounts are handled — since `profiles`/
  `auth.users` are never deleted, `stripe_accounts` is untouched and needs no
  special handling here.
- Revoking already-issued, not-yet-expired access tokens on other devices
  (see the "known limitation" note above).

## Verification bar (same as Batch 1)

- Local `supabase db reset` + manual test: create a test user with no
  bookings → delete succeeds, profile anonymized, login blocked, listings/
  favorites gone. Create a test user with a pending booking → delete is
  blocked with the guard message, nothing changes. Create a test user with a
  `succeeded` payment on an approved, not-yet-ended booking → still blocked.
  Cancel/let that booking resolve → delete now succeeds, booking/payment/
  review rows for that user still exist in the DB afterward, now showing
  "Deleted user" in any UI that renders them.
- `tsc`/`eslint`/`next build` clean on web; `tsc`/`expo lint` clean on
  mobile.
- `code-reviewer` pass before merge, same as every prior phase.
