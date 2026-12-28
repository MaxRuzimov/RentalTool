# Payments — Phase 4: pickup-PIN confirmation, instant payout release

Status: design, not yet built. Builds on Phase 1 (`payments-spec.md`),
Phase 2 (`payments-spec-phase2.md`), and Phase 3 (`payments-spec-phase3.md`
— daily cron job releasing an owner's payout once a rental's `end_date`
has passed, via `releasePayoutForBooking`-shaped logic currently inlined in
`apps/web/src/app/api/cron/release-payouts/route.ts`).

## 1. What Max asked for

Max's idea, in his own words: give the renter a PIN after they pay. At
physical pickup, the renter inspects the tool ("all checkings"), and only
then hands the PIN to the owner. The owner enters it in the app. The
moment it matches, **the payout releases immediately** — not on Phase 3's
next daily cron run.

Max explicitly confirmed (after being shown the tradeoff): releasing the
payout at pin-confirmation time means the platform no longer holds the
money as a buffer against problems that surface *during* the rental
(damage, non-return) — only against "the renter never actually received
a working tool," which the PIN's own confirmation step already covers.
Max accepted this knowingly. Phase 3's daily cron job stays in place as a
**safety net**: if a booking's PIN is never confirmed for any reason, the
cron job still releases that payout once `end_date` passes, exactly as
before. So a booking's payout happens via *whichever* of the two paths
reaches it first — PIN confirmation or the daily cron — never both (see
§6 on idempotency).

## 2. Why the PIN can't just be a `payments`/`bookings` column read by RLS

The whole point of the PIN is that only the **renter** can see the real
value — if the owner could read it directly (even just by viewing their
own booking row, which `payments_select_participant`'s existing RLS policy
already lets them do for every other `payments` column), a dishonest owner
could simply read it off their own dashboard and self-confirm a payout
without the renter ever having physically received anything.

This repo already has exactly this shape of problem solved once:
`booking_contact(booking_id)` in `00000000000004_bookings.sql` — a
`SECURITY DEFINER` function, not a table + RLS policy, that reveals a
*specific* person's phone number only to the *specific* counterparty of an
*approved* booking, re-deriving the permission check inside the function
itself rather than relying on a broad table-level policy. Do the same
thing here, scoped even tighter (reveal only to the renter, never the
owner at all):

- New table `booking_pickup_pins` (`booking_id` PK/FK to `bookings`, `pin`
  text, `attempts` integer default 0, `confirmed_at` timestamptz nullable).
  RLS enabled, but with **zero** select/insert/update/delete policies for
  `authenticated`/`anon` at all — stricter even than `payments` (which at
  least has a read policy for both parties). Every single access to this
  table goes through either the service-role client (webhook: generate;
  `confirmPickup` action: compare/increment) or the one narrow function
  below (renter: reveal).
- New function `booking_pickup_pin(booking_id uuid) returns text`,
  `security definer`, mirroring `booking_contact`'s exact shape: `where
  b.id = ... and b.renter_id = auth.uid() and <payment succeeded>` — no
  owner branch at all (unlike `booking_contact`, which deliberately reveals
  to *either* party). `grant execute ... to authenticated`.

## 3. Pin generation (webhook, additive to Phase 2/3's existing handler)

In `apps/web/src/app/api/webhooks/stripe/route.ts`'s existing
`checkout.session.completed` branch, right alongside the existing
`payments` update, insert a new `booking_pickup_pins` row:

```ts
const pin = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
await supabase
  .from("booking_pickup_pins")
  .insert({ booking_id: booking_id /* from payments.booking_id */, pin })
  .select()
  // onConflict: booking_id is the primary key, so a redelivered webhook
  // event (Stripe retries) must not regenerate/overwrite a pin the renter
  // may have already read and relayed to the owner — insert is a no-op on
  // conflict, same idempotency posture as the existing payments update.
```

(`crypto.randomInt` — Node's built-in, already implicitly available in
this `runtime = "nodejs"` route; no new dependency.)

## 4. Confirming pickup (new Server Action, owner-only)

New `confirmPickup(bookingId: string, enteredPin: string)` in
`apps/web/src/app/bookings/actions.ts` (same file as `approveBooking`/
`cancelBooking`/`declineBooking` — same conventions: re-verify session,
re-verify the caller is the listing's owner, try/catch backstop, friendly
`COPY` messages):

1. Re-verify session; re-verify caller owns the listing behind this
   booking (same pattern as `approveBooking`).
2. Booking must be `status = 'approved'`.
3. Fetch the `payments` row (user's own session client is fine —
   `payments_select_participant` already permits the owner to read it).
   Must be `status = 'succeeded'`. If already `'transferred'`, return a
   friendly "Already confirmed" (idempotent — matches the UI's own
   "already confirmed" state, see §5).
4. Fetch the `booking_pickup_pins` row **via the service-role client**
   (the owner has no RLS-granted read path to this table at all, by
   design — this Server Action's own server-side code is the only thing
   allowed to read the real value, purely for comparison, and must never
   echo it back in any response).
5. **Attempt lockout**: if `attempts >= 5`, return a friendly error
   ("Too many incorrect attempts. The payout will still release
   automatically once the rental ends.") without comparing or
   incrementing further. Five attempts against a 6-digit (1-in-1,000,000)
   space keeps a dishonest owner's self-dealing brute-force chance
   negligible (~0.0005%) while still tolerating a couple of genuine typos.
6. If `enteredPin !== pin`: increment `attempts` (service-role write),
   return a friendly "Incorrect PIN, please try again" error.
7. If it matches: set `booking_pickup_pins.confirmed_at = now()`
   (service-role write — this is purely the record of "the correct PIN was
   entered," independent of whether the payout transfer itself succeeds
   below), then call `releasePayoutForBooking(bookingId)` (§7's shared
   function). If that call succeeds, return success ("Confirmed — payout
   sent"). If it fails (e.g. the owner's `payouts_enabled` somehow lapsed
   since approval — an existing, already-documented Phase 3 §7 edge case),
   still return success for the *confirmation* itself but with a "Confirmed
   — payout pending, will complete automatically" message: the PIN match
   is real and recorded either way, and Phase 3's daily cron will pick this
   exact booking up on its next run since `completed_at` stays null when
   the transfer attempt fails.

## 5. UI

**Renter side** (`/bookings/mine`, approved + non-hourly + payment
`succeeded` + not yet `transferred`): a small highlighted box reading
"Your pickup PIN: `123456` — give this to [owner name] once you've
checked the tool over." Reads the pin via
`supabase.rpc("booking_pickup_pin", { booking_id })` — a `null` result
(payment not yet succeeded, or caller isn't the renter) simply renders
nothing, same "absence is just absence, never an error" posture as every
other optional slot on this page (`ContactInfo`, `ReviewRowSlot`, etc.).
Once `transferred`, replace this box with a plain "Picked up" indicator
(no PIN needed anymore — same spirit as `PaymentBadge`).

**Owner side** (`/bookings/owner-requests`, same eligibility): a new
small Client Component, `ConfirmPickupForm` — a 6-digit text input +
submit button, `useTransition`-driven exactly like `PayNowButton`, with an
inline error message slot for "incorrect"/"too many attempts." On success,
re-render (via `revalidatePath`, same as every other action in
`bookings/actions.ts`) into a "Picked up ✓" indicator.

Both of these are additive UI slots next to the existing `PaymentBadge`/
`PayNowButton`/`ContactInfo` slots already on these two pages — no
existing layout logic changes, just new conditions layered on using the
same `paymentByBookingId`/`listing.price_unit !== "hour"` scoping already
established in Phase 2.

## 6. Interaction with Phase 3's cron job (no double-payout)

No new idempotency concern beyond what Phase 3 already built:
`releasePayoutForBooking` (§7) is the *only* place a Transfer is ever
created from, gated on `bookings.completed_at is null` and using the same
`payout-${bookingId}` Stripe idempotency key Phase 3 already added. Two
possible callers (cron, `confirmPickup`) racing for the same booking is
exactly the "overlapping invocations" scenario Phase 3's code review
already flagged and the idempotency key already closes — no new work
needed here, just confirm the shared function still has that key after
the refactor in §7.

## 7. Refactor: extract `releasePayoutForBooking` out of the cron route

`apps/web/src/app/api/cron/release-payouts/route.ts` currently inlines
the per-booking Transfer-and-DB-update logic directly in its loop body.
Extract it into `apps/web/src/lib/payments/payout.ts`:

```ts
export async function releasePayoutForBooking(
  bookingId: string,
): Promise<{ status: "success" } | { status: "error"; message: string }>
```

Looks up that one booking's `payments` row, listing owner, and
`stripe_accounts` row itself (a single-row version of what the cron
route's batch query does), checks `payouts_enabled`, calls
`stripe.transfers.create` with the same `source_transaction`/fallback
and `idempotencyKey: \`payout-${bookingId}\`` Phase 3 already built,
updates `payments.status = 'transferred'` + `stripe_transfer_id`, and
`bookings.completed_at = now()`. The cron route's loop becomes a thin
wrapper: for each eligible row from its batch query, call this function
and tally `processed`/`failed` from its return value. `confirmPickup`
(§4) calls the exact same function for its one specific booking. This is
a pure refactor of already-shipped, already-reviewed Phase 3 logic —
no behavior change to the cron path, just removing duplication ahead of
a second caller.

## 8. Does this change `cancelBooking`?

Yes — one necessary addition. Today, `cancelBooking` allows cancelling an
`approved` booking any time before `end_date`, refunding via Stripe first
if a `succeeded` payment exists. But once a payout has actually been
**transferred** to the owner (now possible *before* `end_date`, which
Phase 1/2/3 never had to consider since payout always happened strictly
after `end_date` until this phase), refunding the original charge would
need to claw back money that's no longer sitting in the platform's
balance — Stripe requires reversing the associated `Transfer` before (or
as part of) refunding a charge that has one, which is real additional
complexity this phase is not scoping to build.

Fix: `cancelBooking`'s eligibility check gains one more condition — if the
`payments` row's `status` is already `'transferred'`, cancellation is no
longer allowed through the app (same "This booking can no longer be
cancelled" message already used for the existing end-date cutoff). This
is a narrow, correctness-necessary addition, not scope creep: without it,
`cancelBooking`'s existing refund logic would hit a real Stripe error (or
worse, a confusing partial state) the first time anyone tries to cancel a
booking whose payout already went out via a PIN confirmation.

## 9. Explicitly out of scope this phase

- Any UI/flow for **hourly-priced listings** — they have no checkout or
  payout flow at all (Phase 2 §4), so no PIN is ever generated for them;
  `ConfirmPickupForm`/the renter's PIN box are both gated the same way
  `PayNowButton`/`PaymentBadge` already are.
- Any time-based restriction on *when* a PIN can be confirmed (e.g.
  blocking confirmation before `start_date`). Trust the real-world
  process — the owner only has a PIN to enter once the renter has
  actually handed it over, which practically can't happen before pickup.
- Resetting/regenerating a PIN (e.g. if a renter loses it, or wants a new
  one after a lockout). Not built this pass — if this becomes a real
  support need, address later.
- Any change to Phase 3's daily cron job's own eligibility query or
  schedule — it keeps working exactly as before, as the fallback.
- A UI affordance for the *renter* to see how many incorrect attempts the
  owner has made, or to be notified of a lockout. Out of scope (same
  "data over UI" deferral posture as Phase 3 §7's "payout sent" indicator).

## 10. Verification bar

- Real test-mode run: complete a real Checkout Session, confirm a
  `booking_pickup_pins` row is created with a 6-digit pin, confirm
  `booking_pickup_pin()` returns it when called as the renter and returns
  null/nothing when called as the owner or a stranger (a real RLS/
  SECURITY DEFINER boundary test, not just code reading — same bar Phase
  1 held for `stripe_accounts`).
- `confirmPickup` with the correct PIN triggers a real Stripe Transfer
  (test mode) and leaves `payments.status = 'transferred'`,
  `bookings.completed_at` set, `booking_pickup_pins.confirmed_at` set.
- `confirmPickup` with a wrong PIN increments `attempts` and does NOT
  call Stripe at all.
- After 5 wrong attempts, a 6th attempt (even the genuinely correct PIN)
  is rejected without comparing — confirm via a direct DB check that
  `attempts` stops incrementing past 5 and no Transfer is ever created.
- Confirm the cron job (Phase 3) correctly skips a booking that was
  already paid out via `confirmPickup` (same `completed_at is null`
  filter, now exercised by a second real writer).
- Confirm `cancelBooking` now correctly refuses to cancel a booking whose
  payment is `'transferred'`, with existing refund-eligible (not yet
  transferred) bookings unaffected.
- Clean `tsc`/lint/`next build`, as every prior phase. Use a **local**
  Supabase instance for this (per Phase 3's own precedent) — this is
  real-money-adjacent logic, keep it off production until merged and
  reviewed.
