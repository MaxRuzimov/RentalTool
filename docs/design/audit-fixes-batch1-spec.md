# Audit fixes — Batch 1 (security & logic bugs)

Source: a full-project health-check Max requested (2026-12-28), run as two parallel
read-only audits — one on the payments system (Phases 1-4), one on the rest of the
codebase. This spec covers every concrete bug/gap those two audits found. Mobile
*feature-parity* gaps that are genuinely new feature builds (payments UI, favorites,
blocked-dates picker, booking badges, in-app account deletion) are explicitly **out of
scope** for this batch — those become their own later phases, same pattern as the
payments phases. This batch is bug fixes only.

Work on an isolated `git worktree` (`feature/audit-fixes-batch1`), same convention as
every phase before this. Re-verify `tsc`/lint/`next build` (web) and `tsc`/`expo lint`
(mobile) clean before handing back. `code-reviewer` runs before merge, same as every
prior phase.

---

## 1. DB: a booking can be inserted directly as `approved` (critical)

**File**: `supabase/migrations/00000000000004_bookings.sql`. The INSERT RLS policy
(`"Renters can insert their own bookings"`) only checks `auth.uid() = renter_id` — it
does not constrain `status`, `completed_at`, dates, or that the listing isn't the
renter's own. `bookings_enforce_transition` only runs `before update`, not `before
insert`. A hand-built REST call (any logged-in user, using the public anon key the web
app already ships) can `insert` a row with `status: 'approved'` directly, which
immediately: (a) unlocks `booking_contact()`'s phone-number reveal, (b) satisfies the
review INSERT policy (fake review without ever renting), (c) blocks a competitor's
calendar via `booking_has_approved_overlap`.

**Fix**: new migration `00000000000017_bookings_enforce_insert.sql` adding a
`before insert` trigger (new function, do not touch the existing
`bookings_enforce_transition` which only needs to keep covering updates) that rejects
an insert unless:
- `new.status = 'pending'`
- `new.completed_at is null`
- `new.start_date >= current_date` (this is intentionally fine to add at INSERT time,
  unlike a table CHECK — a CHECK re-evaluates on every UPDATE too and would start
  rejecting legitimate status transitions once real time passes a booking's
  `start_date`; a `before insert` trigger only ever fires once, at creation)
- the target listing exists, has `status = 'published'`, and its `owner_id <>
  new.renter_id`

Raise a clear exception message in each case. Verify locally: the existing app flow
(`createBookingRequest` on both web and mobility) still inserts successfully
unchanged; a hand-built insert attempting `status: 'approved'`, a past `start_date`, an
own-listing booking, or a booking against an `unpublished` listing are each rejected.

## 2. DB: two overlapping requests can both be approved (critical)

**File**: same migration file as #1, or its own new migration (your call) —
`bookings`'s overlap protection today is purely application-level (`approveBooking`'s
re-check, `booking_has_approved_overlap`), which is a genuine read-then-write race: two
`approveBooking` calls on two different `pending` requests for overlapping dates on the
same listing, fired close enough together, can both pass the check before either
`UPDATE` lands.

**Fix**: add a real DB-level exclusion constraint:
```sql
create extension if not exists btree_gist;

alter table public.bookings
  add constraint bookings_no_overlapping_approved
  exclude using gist (
    listing_id with =,
    daterange(start_date, end_date, '[]') with &&
  )
  where (status = 'approved');
```
Before applying, check there's no already-existing overlapping-approved data that
would make the migration fail to apply (there shouldn't be, in practice, since the
app-level check has been active since M5 — but verify against both local and, if
possible, a read-only check against the real schema). `approveBooking`'s own
`UPDATE ... set status = 'approved'` will now also fail at the DB level if it races
past its own application-level check — catch that specific Postgres exclusion-violation
error in both `approveBooking` implementations (web + mobile) and surface the existing
`COPY.conflictAtApproval` copy instead of a raw/ugly DB error.

## 3. Web: price can drift between approval and payment (important)

**File**: `apps/web/src/lib/payments/checkout.ts:58` reads `price_amount`/`price_unit`
live off `listings` at checkout time, not at booking-request time. An owner can approve
a request priced at the listing's price *today*, then edit the listing's price before
the renter pays — the renter is charged whatever the listing's price is *at checkout*,
not what they originally requested.

**Fix**: lock the price onto the booking at request-creation time (not approval time —
simpler, and means the renter always sees/pays exactly what they originally asked
for). Add `locked_price_amount numeric(10,2)` and `locked_price_unit text` (nullable —
existing historical bookings before this migration simply have no locked price) to
`bookings` via a new migration. Populate both in `createBookingRequest` (web
`apps/web/src/app/bookings/actions.ts` and mobile
`apps/mobile/src/lib/bookings/actions.ts`) from the listing's current price at the
moment of insert. In `checkout.ts`, prefer `booking.locked_price_amount`/
`locked_price_unit` when present, falling back to the live `listings` value only for
pre-migration bookings that have no locked price. Also surface the locked price
(if present) wherever a booking's "amount" is already shown in the UI, if that's a
small change — not required to rebuild any UI, just don't contradict the locked value.

## 4. Web+mobile: deleting a listing silently destroys paid bookings (important)

**Files**: `apps/web/src/app/listings/actions.ts:237` (`deleteListing`) and its mobile
copy in `apps/mobile/src/lib/listings/actions.ts`. `bookings.listing_id` is
`on delete cascade` (and `payments`/`booking_pickup_pins` cascade from `bookings`,
`conversations` cascades from `listings` too) — deleting a listing with an active or
paid booking silently wipes the booking, payment record, PIN, and chat history with no
refund ever issued and no trace anything happened.

**Fix**: add a guard at the top of `deleteListing` (both web and mobile) that blocks
deletion — returning a clear error asking the owner to resolve these bookings first —
if there exists, for this listing, any booking that is either:
- `status in ('pending', 'approved')`, OR
- has an associated `payments` row with `status in ('pending', 'succeeded',
  'transferred', 'partially_refunded')` (i.e. money has moved or a checkout is in
  flight and hasn't been fully refunded)

A booking that's `cancelled`/`declined` with no non-refunded payment does not block
deletion — only genuinely active/financially-live bookings do. This is a scoped guard,
not a full soft-delete redesign (flag soft-delete as a reasonable future improvement in
your handoff notes, but don't build it this batch).

## 5. Web: no Stripe idempotency key on refunds → double-refund race (important)

**File**: `apps/web/src/app/bookings/actions.ts:258`, `stripe.refunds.create(...)` has
no idempotency key — unlike `payout.ts`'s `stripe.transfers.create` which already has
`{ idempotencyKey: \`payout-${bookingId}\` }` for exactly this reason. Two concurrent
`cancelBooking` calls (double-click, retry, renter+owner racing) can both pass the
`allowed` check and both call `stripe.refunds.create` — in the <48h partial-refund path
this is actually exploitable (two concurrent 50% refunds sum to 100%).

**Fix**: add `{ idempotencyKey: \`refund-${bookingId}\` }` to that call, same
convention as the existing Transfer call.

## 6. Web+mobile: stale pending requests can be approved after their dates have passed (medium)

**Files**: `approveBooking` in both `apps/web/src/app/bookings/actions.ts` and
`apps/mobile/src/lib/bookings/actions.ts`. Nothing stops an owner from approving a
`pending` request whose `end_date` is already in the past (sat unanswered for weeks).
That's instantly eligible for `createCheckoutSession` and the payout cron.

**Fix**: add a guard before the overlap re-check: if `booking.end_date <
todayISODate()`, return a new `COPY.requestExpired` error — something like "This
request's dates have already passed — please decline it instead of approving it." —
on both web and mobile, same copy.

## 7. Mobile: `approveBooking` skips the Stripe payout-readiness gate (medium)

**File**: `apps/mobile/src/lib/bookings/actions.ts` — web's `approveBooking`
(`apps/web/src/app/bookings/actions.ts:363-373`) blocks approving a non-hourly listing's
request until the owner's `stripe_accounts.payouts_enabled` is true; mobile's copy of
`approveBooking` has no such check at all. Port the exact same guard to mobile
(select `price_unit` alongside the existing listing select, select
`stripe_accounts.payouts_enabled` for the current user, same `COPY.payoutsNotReady`
message — reuse the exact same copy as web for consistency).

## 8. Mobile: booking cancellation bypasses every refund/payout safeguard (critical — the single worst finding)

**File**: `apps/mobile/src/lib/bookings/actions.ts`'s `cancelBooking` writes
`status: 'cancelled'` straight to the DB with none of web's `cancelBooking` protections:
no Stripe refund is ever issued, there's no guard blocking cancellation once
`payments.status === 'transferred'` (payout already sent to the owner), and no guard
blocking cancellation of an already-ended `approved` booking. A renter who pays on web
then cancels from mobile leaves their money stuck on the platform's Stripe balance
forever (the payout cron only picks up bookings still `status = 'approved'`). This is
the one item in this whole batch that genuinely needs a design decision, not just a
patch, because refunding requires the Stripe *secret* key and the service-role
Supabase client — both of which only exist in the Next.js web server, never on the
mobile device.

**Fix** (mirrors the `releasePayoutForBooking` extraction precedent from Phase 4):

1. In `apps/web/src/app/bookings/actions.ts`, extract `cancelBooking`'s entire body
   (everything after "verify caller is renter or owner") into a new shared function,
   e.g. `apps/web/src/lib/bookings/cancelBookingCore.ts`:
   `export async function cancelBookingCore(bookingId: string, userId: string):
   Promise<BookingActionState>` — takes an already-authenticated `userId` instead of
   pulling it from a Next.js session cookie, so it's callable from a context that
   authenticated differently (a bearer token, below). The existing Server Action
   `cancelBooking(bookingId)` becomes a thin wrapper: verify the Next.js cookie session,
   call `cancelBookingCore(bookingId, user.id)`, do the two `revalidatePath` calls,
   return the result.
2. Add a new Next.js Route Handler, `apps/web/src/app/api/bookings/[id]/cancel/route.ts`
   (`POST`): read `Authorization: Bearer <token>` from the request, verify it via
   `createClient()`'s underlying Supabase client's `auth.getUser(token)` (there's
   precedent for verifying a bearer token server-side if any existing route already
   does this — check the Stripe webhook route and the cron route for this project's
   conventions on auth-header-checked routes; if no precedent for *user* bearer-token
   verification exists yet, use `supabase.auth.getUser(token)` directly, which Supabase
   supports for exactly this purpose), call `cancelBookingCore(bookingId, user.id)`,
   return its result as JSON with an appropriate status code.
3. In `apps/mobile/src/lib/bookings/actions.ts`, change `cancelBooking` to:
   get the current session's access token (`supabase.auth.getSession()`), `POST` to
   `${API_BASE_URL}/api/bookings/${bookingId}/cancel` with that bearer token, parse the
   JSON response. Check how the mobile app already knows the web app's base URL (likely
   an existing env var/constant next to the Supabase URL config — reuse it, don't
   invent a second one) — if none exists, add one
   (`EXPO_PUBLIC_API_BASE_URL=https://rental-tool-web.vercel.app`, with a local-dev
   fallback) following this project's existing `EXPO_PUBLIC_*` env var convention.
4. Do NOT change `createBookingRequest`/`approveBooking`/`declineBooking` to go through
   this same proxy pattern in this batch — only `cancelBooking` actually touches
   secrets (Stripe refund, service-role write). The others stay as direct mobile→DB
   calls, protected by RLS + the DB triggers (including the new ones from #1/#2 above),
   consistent with this batch's "bug fixes, not an architecture migration" scope.

Verify: a renter who paid on web, then cancels from the mobile app, actually gets a
real Stripe refund (test against local/test-mode), and a `transferred` booking's
cancellation is correctly rejected via the mobile app too (not just web).

## 9. Web: chat participants can fabricate what the other person sees (medium)

**File**: `supabase/migrations/00000000000010_chat.sql`. Two separate issues:

(a) `messages.created_at` has `default now()` but nothing stops a client `INSERT` from
supplying its own value, letting a sender backdate a message (e.g. to dodge the
unread-count's `created_at > last_read_at` comparison). Fix: add a `before insert`
trigger on `messages` that unconditionally sets `new.created_at := now()`, ignoring
whatever the client sent.

(b) `conversations.last_message_preview`/`last_message_at` can be set directly by
either participant via a normal `UPDATE` (the existing `conversations_enforce_columns`
trigger deliberately allows it — see that function's own comment, which the audit
found is wrong: it lets a participant show the other party fabricated preview text
that was never actually sent, e.g. "Deal agreed at $0"). Fix: lock these two columns so
they can only be changed by the existing `touch_conversation_on_message` trigger, never
by a direct client `UPDATE`. Suggested mechanism — a transaction-local sentinel GUC:
```sql
create or replace function public.touch_conversation_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.trusted_conversation_touch', 'true', true);
  update public.conversations
  set last_message_at = new.created_at,
      last_message_preview = left(new.body, 140)
  where id = new.conversation_id;
  return new;
end;
$$;
```
and in `conversations_enforce_columns`, replace the current "no security stake, left
open" comment/behavior with:
```sql
if (new.last_message_at is distinct from old.last_message_at
    or new.last_message_preview is distinct from old.last_message_preview)
   and coalesce(current_setting('app.trusted_conversation_touch', true), 'false') <> 'true'
then
  raise exception 'conversations: last_message_at/last_message_preview may only be set by the system';
end if;
```
Verify empirically (this GUC-sentinel pattern needs a real local test, not just a read):
a direct client `UPDATE` attempting to set either column is rejected; sending a real
message still correctly bumps both columns via the trigger path.

## 10. Web: the location geocode cache is writable by any authenticated user (low-medium)

**File**: `supabase/migrations/00000000000009_listing_location_map.sql` — the
`"Authenticated users can add geocode cache entries"` policy lets any logged-in user
insert an arbitrary `(location_key, lat, lng)` row, poisoning the map pin for every
future listing typed with that location string.

**Fix**: drop that INSERT policy (keep the existing read policy — reading the cache is
still fine for any authenticated user). Change `geocodeLocation` in
`apps/web/src/lib/listings/geocode.ts` so its cache-write path uses a service-role
client (`createServiceClient()`) instead of the caller's session client — reads can
stay on the session client. Check the call site(s) in
`apps/web/src/app/listings/actions.ts` to confirm nothing else assumed the
session-client insert would succeed.

## 11. Web: `getLocationSuggestions` has no auth check and no rate limit (low-medium)

**File**: `apps/web/src/app/listings/locationSuggestions.ts` — this Server Action
calls out to OSM Nominatim (a free, usage-policy-limited external service) with zero
login requirement, so a script hitting it in a loop risks getting Vercel's IP banned
from Nominatim entirely, breaking map geocoding for everyone.

**Fix** (required part): require an authenticated session — mirror every other action's
`const { data: { user} } = await supabase.auth.getUser(); if (!user) return [];` guard —
before calling `searchLocationSuggestions`. (Optional, don't block the batch on this: a
lightweight best-effort in-memory per-instance rate limit/debounce as a secondary layer
— note in your handoff that proper cross-instance rate limiting would need real
infrastructure like Upstash Redis, out of scope here.)

## 12. Mobile: `ContactInfo.tsx` still tells users to "arrange payment directly" (medium — confusing/bad UX, not a security bug)

**File**: `apps/mobile/src/components/ContactInfo.tsx:33`. Exact same bug web had
before M26's fix — the footer line needs to stop saying "Arrange pickup and payment
directly" once a booking is actually paid online.

**Fix**: mirror web's exact fix (`apps/web/src/components/bookings/ContactInfo.tsx`):
add an `isPaid?: boolean` prop (default `false`), render "Arrange pickup." when `true`,
else the existing copy. Wire `isPaid` from mobile's booking screens
(`apps/mobile/app/(tabs)/bookings/mine.tsx` and `owner-requests.tsx` — check actual
file paths/names, these are from memory) by querying that booking's `payments.status`
(a plain read against the existing `payments` table — RLS already permits a
participant to read their own booking's payment row, confirmed by this audit) and
computing `isPaid = status === 'succeeded' || status === 'transferred'`. This is a
read-only query addition, NOT the start of building mobile payments UI (no "Pay now"
button, no PIN UI — that's explicitly a separate future phase) — just enough to stop
mobile showing misleading copy on an already-paid booking.

## 13. Web: unread badge can show messages you already read as unread (low)

**File**: `apps/web/src/app/messages/[id]/page.tsx`'s `markConversationRead(id)` only
fires on page load (a Server Component re-render), not when `MessageThread.tsx`
appends new messages live via Realtime while the thread stays open and focused. Chat
for 10 minutes, navigate away, and the header badge shows unread messages you already
saw.

**Fix**: in `MessageThread.tsx` (the Client Component), call `markConversationRead`
again whenever a new incoming message arrives via the Realtime subscription while the
thread is mounted (debounce if multiple arrive in a burst — no need to call it on
every single message, once per burst is enough). Also consider calling it again on a
`window` focus event in case messages arrived while the tab was unfocused — your call
on whether that's worth the complexity this batch; the live-message case is the
must-fix.

## 14. Mobile: booking actions have no error handling (low)

**File**: `apps/mobile/src/lib/bookings/actions.ts` — unlike web's M14 fix (every
action wrapped in try/catch so an unexpected network/timeout failure returns a
friendly error instead of throwing), mobile's copy has no such wrapping anywhere.
**Fix**: wrap each exported function's body in try/catch, same pattern as web's
`actions.ts`, returning `{ status: "error", message: "Could not ... Please try
again." }` on an unexpected throw.

---

## Explicitly out of scope for this batch (separate future phases)

- Full mobile payments UI (pay now / paid badge / PIN entry & display / payouts setup)
- Mobile favorites (saved/heart tab)
- Blocked-dates-aware date picker on mobile's request-to-rent screen
- Mobile pending/approved booking badges
- In-app "delete my account" (web + mobile) — needed before App Store/Play Store
  submission, tracked as its own phase
- A full soft-delete redesign for listings (this batch only adds a narrow guard, #4)
- Real cross-instance rate limiting infrastructure (#11 only adds the required auth
  check)

## Verification bar (same as every prior phase)

- Clean `tsc`, `next lint`/`expo lint`, `next build` on both apps
- Local Supabase instance (not production) for every new migration/trigger — verify
  both the "legitimate flow still works" and "the specific attack/bug scenario is now
  rejected" directions for each numbered item above
- `code-reviewer` pass before merge
- `MILESTONES.md` gets a new row documenting this batch, same level of detail as prior
  milestones (what was found, what was fixed, how it was verified, anything still
  needing something from Max)
