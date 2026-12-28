# Payments — Phase 3: owner payout release

Status: design, not yet built. Follows Phase 1 (`payments-spec.md` — owner
Stripe Connect onboarding, `stripe_accounts` table, `bookings.completed_at`
added but unused) and Phase 2 (`payments-spec-phase2.md` — checkout,
webhook, refunds; `payments` table).

## 1. What this phase does

Max's decision (recorded in memory `project_payments_business_decisions`):
owner payout is **held until the rental period ends**, not paid out
instantly at booking time. Phase 2 collects the money into the platform's
own Stripe balance (via "separate charges and transfers," chosen
specifically so funds could be held like this — see `payments-plan.md`'s
architecture note and Phase 1's spec). Phase 3 is the other half: actually
moving the owner's share from the platform's balance to the owner's
connected Stripe account once the rental is over, via Stripe's `Transfer`
API.

Owner receives `amount_rental_cents` only (the undiminished listed price —
Max's decision that the 12%/HST fee comes entirely from the renter's side,
already implemented in Phase 2's `computeCheckoutAmounts`). The platform
keeps `amount_fee_cents + amount_hst_cents`.

## 2. Why a scheduled job, not a page-load check

Every prior phase's "refresh on load" pattern (e.g. `/profile/payouts`
re-reading Stripe on each visit) doesn't fit here: nobody necessarily
*visits* a page the moment a rental ends. A renter's or owner's own booking
list refresh can't be the trigger — the whole point is that neither party
needs to do anything for the payout to happen.

This needs a real scheduled job. Vercel supports Cron Jobs natively
(`vercel.json`'s `crons` array — a path + a cron schedule, Vercel hits that
route on schedule, no separate infrastructure). Use a daily schedule
(`0 13 * * *`, ~8am America/Toronto — not exactly a wall-clock-boundary
time per this project's own scheduling convention, and run once rentals
from "yesterday" have unambiguously ended everywhere relevant). Vercel's
Hobby plan allows daily-or-less-frequent cron jobs, which is enough here —
payout a day after rental end is a completely reasonable SLA, nobody is
waiting for it moment-to-moment the way a checkout redirect is.

Vercel's documented convention: set a `CRON_SECRET` env var, and Vercel
automatically sends `Authorization: Bearer <CRON_SECRET>` on requests it
triggers from `vercel.json`'s cron config. The route handler checks that
header and rejects (401) anyone else — this is the only auth this endpoint
needs; it's not reachable usefully by a normal user token at all (no
session cookie would pass this check), so there's no separate RLS-style
concern here. Runs with the service-role client throughout, same as the
webhook handler (Phase 2) — this route has no "current user," it processes
every eligible booking on the platform in one pass.

## 3. Eligibility query

A booking is ready for payout release when **all** of:
- `bookings.status = 'approved'` (never got cancelled)
- `bookings.end_date < today` (rental period is over — same `todayISODate()`
  helper already used everywhere else in `bookings/actions.ts`; a plain
  calendar-date compare, no timezone math needed since `end_date` is
  already a `date` column, not a timestamp)
- `bookings.completed_at is null` (haven't already processed this booking —
  the idempotency guard)
- a `payments` row exists with `status = 'succeeded'` (actually paid; an
  hourly-listing booking, which never has a `payments` row at all, is
  correctly never selected)
- the listing's owner has a `stripe_accounts` row with
  `payouts_enabled = true` (should always be true by now, since Phase 2's
  `approveBooking` gate already required this at approval time — but an
  owner could in theory disconnect/lose Connect eligibility later, flagged
  as an edge case in §7)

Note on refunds: `cancelBooking`'s existing eligibility check
(`booking.status === "approved" && booking.end_date >= today`) already
means a booking can't be cancelled — and therefore can't be refunded —
once `end_date` has passed. So by the time this job's query runs, a
`succeeded` payment row it finds is final; no risk of a payout racing a
refund that's still possible to issue through the app. (A refund issued
through the Stripe Dashboard directly, bypassing the app, is a real but
out-of-scope edge case — see §7.)

## 4. The Transfer itself

```ts
await stripe.transfers.create({
  amount: payment.amount_rental_cents,
  currency: "cad",
  destination: stripeAccount.stripe_account_id,
  source_transaction: payment.stripe_charge_id, // see below
  transfer_group: booking.id,
});
```

`source_transaction` ties the transfer to the original charge — the
correct, Stripe-recommended shape for "separate charges and transfers"
(lets Stripe hold/net the transfer against that specific charge's own
balance-availability timing, and is what actually makes a later dispute on
that charge debit the *platform's* balance rather than silently leaving the
connected account on the hook for money it already received). This needs
the **charge id**, which Phase 2 never stored (it only stored
`stripe_payment_intent_id`). Add it:

- New nullable `payments.stripe_charge_id text` column (migration).
- Phase 2's webhook handler, in the existing `checkout.session.completed`
  branch, already receives the full Checkout Session object; expand the
  session retrieval (or the event's `payment_intent` field) to also grab
  the resulting charge id — `session.payment_intent` is just an ID unless
  expanded, so either add `expand: ["payment_intent"]` when the handler
  needs the charge, or make a second small `stripe.paymentIntents.retrieve`
  call reading `latest_charge`. Store it alongside `stripe_payment_intent_id`
  in the existing update. This is a small, additive change to Phase 2's
  already-shipped webhook handler — not a new concept, just one more field
  captured at the same point `stripe_payment_intent_id` already is.

If `source_transaction` turns out to be awkward to retrofit (e.g. the
charge id genuinely isn't obtainable for some already-completed Phase 2
payments made before this migration ships), falling back to a plain
`Transfer` without `source_transaction` (drawing from the platform's
general available balance rather than a specific charge) is acceptable as
a backstop *only* for that gap — call this out explicitly in the PR if the
implementing agent hits it, don't silently paper over it.

## 5. What marks a booking "done"

After a successful `stripe.transfers.create()` call:
- `payments.status` gets a new terminal value: add `'transferred'` to the
  existing CHECK constraint (`'pending', 'succeeded', 'expired', 'refunded',
  'partially_refunded', 'transferred'`) — this is the UI's future signal if
  a "payout sent" indicator is ever added (out of scope to build this
  phase, but the data should already distinguish "paid by renter" from
  "paid out to owner" for whenever that's wanted).
- store the new `stripe_transfer_id` (another new nullable `payments`
  column) for traceability/support purposes.
- `bookings.completed_at = now()` — this is the idempotency guard for this
  job's own next run, AND the field Phase 1 added specifically anticipating
  this moment.

Both updates (payments + bookings) should happen in the same job
invocation, after the Transfer call succeeds; if the Transfer call itself
throws, skip that booking (log it, move on to the next one in the batch —
one owner's bad Connect state shouldn't block everyone else's payout) and
let the next day's run retry it (it's still eligible — `completed_at` was
never set).

## 6. Route handler shape

New `apps/web/src/app/api/cron/release-payouts/route.ts`:
- `export const runtime = "nodejs"` (matches the webhook route's own
  reasoning — Stripe SDK needs Node, not Edge).
- Validate `Authorization: Bearer ${process.env.CRON_SECRET}` first; `401`
  if missing/wrong. (`CRON_SECRET` unset entirely should also reject
  everything, not silently allow — same "never silently neuter yourself in
  prod" posture as Phase 2's webhook secret check, just inverted: here
  "unconfigured" must mean "lock the door," not "skip verification.")
- Service-role client (`createServiceClient()`, already built in Phase 2)
  queries the eligible set from §3 — a single query joining `bookings` →
  `payments` → `listings` → `stripe_accounts`, or a `payments`-rows-first
  query since that's the smaller, more selective table.
- Loop over eligible rows, `stripe.transfers.create` per §4, update both
  tables per §5, `console.error` + continue past any individual failure (do
  not let one bad row 500 the whole run — same per-item resilience as the
  general spirit of this codebase's try/catch conventions elsewhere, just
  applied per-loop-iteration instead of per-request).
- Return a small JSON summary (`{ processed: N, failed: M }`) — useful from
  Vercel's own cron invocation logs, no UI consumes this.

`vercel.json` (new, at the repo root or `apps/web/` — match wherever
Vercel's Root Directory setting actually points for this project; check
before assuming) gets:

```json
{
  "crons": [
    { "path": "/api/cron/release-payouts", "schedule": "0 13 * * *" }
  ]
}
```

## 7. Explicitly out of scope this phase

- **Disputes/chargebacks against an already-transferred charge.** Stripe's
  own Connect reserve/risk mechanics are the real backstop here (this is
  exactly the scenario "separate charges and transfers" is designed to
  make survivable for the platform, vs. destination charges), not
  something this codebase needs to build logic for. Not evaluated further
  this phase.
- **An owner who disconnects Stripe or loses `payouts_enabled` between
  booking approval and rental end.** The eligibility query in §3 already
  requires `payouts_enabled = true` *at payout time*, so this booking
  simply never gets picked up by the cron job until/unless the owner
  re-completes onboarding — it is not silently lost (payment stays
  `succeeded`, `completed_at` stays null, so it's still eligible and will
  be picked up automatically the next run after the owner fixes their
  account). No special-case code needed, just confirm the query actually
  behaves this way (don't accidentally mark `completed_at` before
  confirming the Transfer succeeded).
- **A UI indicator of payout status** for either party (e.g. "Payout sent"
  on the owner's booking row). The data (`payments.status = 'transferred'`)
  is captured so this is cheap to add later, but no page changes this
  phase — mirrors this project's own "ship the data, defer the UI" pattern
  used elsewhere (e.g. M17's deferred map-view toggle).
- **Partial-rental-period payouts, early release, or any manual
  owner-initiated "release my payout now" action.** Flat daily batch job
  only.
- **Email/notification to the owner that a payout happened.** Same
  deferred-notifications posture as every other phase (M20's chat and
  Phase 1/2 both left email notification out).

## 8. Verification bar (mirrors Phase 1/2's own standard)

- Real test-mode run: complete a real Checkout Session (Stripe test card),
  manually backdate that booking's `end_date` in the local/dev DB to
  "yesterday" (can't wait a real day in a test), run the route handler
  directly (not waiting for Vercel's own cron scheduler), confirm:
  real `Transfer` object created in Stripe test mode, `payments.status`
  becomes `transferred`, `stripe_transfer_id` populated, `completed_at`
  set.
- Confirm **idempotency**: running the handler a second time immediately
  after must not re-transfer the same booking (query should no longer
  select it since `completed_at` is now set).
- Confirm the `CRON_SECRET` check actually rejects an unauthenticated
  direct call to the route (a plain `curl` with no/wrong header → 401).
- Confirm an hourly-priced listing's booking (no `payments` row at all) is
  never selected, and does not error the batch.
- Confirm an owner with `payouts_enabled = false` is correctly skipped
  (not transferred, not marked `completed_at`), and that a *different*
  eligible booking in the same batch still gets processed (one bad row
  doesn't block the rest).
- Clean `tsc`/lint/`next build`, as every prior phase.
