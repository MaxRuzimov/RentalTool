# Payments — Implementation Spec (Phase 2: checkout, webhook, refunds)

Builds on `docs/design/payments-plan.md` (business/regulatory context) and `docs/design/payments-spec.md` (Phase 1: `stripe_accounts` schema + owner Connect onboarding, already shipped as M25). Read both first.

## 1. Business decisions this phase resolves

| Question | Decision |
|---|---|
| Commission split | **Renter-side fee.** The renter pays the listing's existing computed rental price, *plus* a 12% service fee, *plus* 13% HST on that fee — shown as separate line items at checkout. The owner receives the full listed rental price, undiminished, once Phase 3 ships the actual payout transfer. (Max's choice, over the alternative of deducting 12% from the owner's payout — chosen because it's simpler to explain to owners: "your price is your price.") |
| Charge timing | **Pay at approval** (`payments-plan.md` §4.2 Option A) — a booking request is unchanged (free, no payment) until the owner approves it; only then is the renter prompted to pay. Matches the existing `pending → approved` mental model already in the product. |

## 2. Key architecture decision: do NOT touch `bookings.status` or `bookings_enforce_transition`

`00000000000004_bookings.sql`'s transition trigger is a tightly-closed state machine (exactly four legal transitions, each gated to a specific caller) with no mechanism for a service-role/webhook-driven update — and critically, it unconditionally rejects any `UPDATE` that doesn't change `status` (`if new.status = old.status then raise exception`). Modifying it to accommodate payment-driven writes would be real surgery on the single most safety-critical trigger in this codebase, for no real benefit:

**Decision: payment state lives entirely in a new, separate `payments` table, never on `bookings` itself.** `bookings.status` keeps transitioning exactly as it does today (`pending → approved` already blocks the dates for every other request the moment an owner approves — that existing behavior is *reused*, not replaced, as the double-booking gate; payment is purely an additional, independently-tracked requirement layered on top, exactly as `payments-plan.md` §4.2 Option A anticipates). This phase adds zero changes to `00000000000004_bookings.sql`'s trigger, RLS, or transition table. `bookings.completed_at` (added in Phase 1, still unused) also stays untouched this phase — it's Phase 3's concern.

Consequence: a `payments` row's own status is independently owned by server-side code (the webhook handler, running with the Supabase **service role** key — not a user session) — never written by RLS-gated user UPDATEs at all. See §4's RLS for how that's enforced.

## 3. Schema

New migration `supabase/migrations/00000000000013_payments_phase2.sql`:

```sql
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id text unique,
  -- All amounts in cents (Stripe's own convention) to avoid float rounding
  -- entirely. Snapshotted at Checkout Session creation time, not
  -- re-derived later — a listing's price can change after a historical
  -- booking (payments-plan.md §4.1).
  amount_rental_cents integer not null,
  amount_fee_cents integer not null,       -- 12% of amount_rental_cents
  amount_hst_cents integer not null,       -- 13% of amount_fee_cents
  amount_total_cents integer not null,     -- rental + fee + hst = what the renter is actually charged
  status text not null default 'pending'
    check (status in ('pending', 'succeeded', 'expired', 'refunded', 'partially_refunded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.payments enable row level security;

-- Either party to the booking can read the payment row (so /bookings/mine
-- can show "paid" status, and /bookings/owner-requests can show the owner
-- their renter has paid). No insert/update/delete policy for `authenticated`
-- or `anon` at all — every write to this table happens exclusively through
-- the service-role client (createCheckoutSession and the webhook handler),
-- which bypasses RLS entirely. This is deliberately the simplest possible
-- RLS shape: read-only for end users, full-stop.
create policy "payments_select_participant" on public.payments
  for select using (
    exists (
      select 1 from public.bookings b
      where b.id = payments.booking_id
        and (b.renter_id = auth.uid()
             or exists (select 1 from public.listings l where l.id = b.listing_id and l.owner_id = auth.uid()))
    )
  );

create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();
```

No change to any existing migration file.

## 4. Fee calculation (shared helper)

New `apps/web/src/lib/payments/pricing.ts`:

```ts
export function computeCheckoutAmounts(rentalTotal: number) {
  const amount_rental_cents = Math.round(rentalTotal * 100);
  const amount_fee_cents = Math.round(amount_rental_cents * 0.12);
  const amount_hst_cents = Math.round(amount_fee_cents * 0.13);
  const amount_total_cents = amount_rental_cents + amount_fee_cents + amount_hst_cents;
  return { amount_rental_cents, amount_fee_cents, amount_hst_cents, amount_total_cents };
}
```

`rentalTotal` comes from the existing `estimatePrice()` (`apps/web/src/lib/bookings/pricing.ts`) applied to the booking's actual stored `start_date`/`end_date` and the listing's *current* `price_amount`/`price_unit` at the moment checkout is created — same source of truth `RequestToRentForm` already uses, just read server-side instead of client-side.

**Hourly-priced listings are out of scope this phase.** `estimatePrice()` returns `{ kind: "hourly_no_total" }` for `price_unit === "hour"` by existing design (spec §3.3's own justification, unchanged) — there is no deterministic total to charge. `approveBooking` (§6 below) must reject attempting to approve-with-payment for an hourly listing with a clear error, rather than silently skipping payment or crashing. (This is a real product gap worth flagging to Max once this phase ships — out of this phase's scope to solve, just must not crash or silently bypass payment.)

## 5. Owner payout-readiness gate

An owner who hasn't completed Phase 1's Stripe Connect onboarding (`stripe_accounts.payouts_enabled = false` or no row at all) must not be able to approve a request into a paid-checkout flow — Phase 3 would have no way to ever pay them. Add this check to the *existing* `approveBooking` (`apps/web/src/app/bookings/actions.ts`) immediately after the existing ownership check, before the existing overlap recheck: if the listing's owner has no `stripe_accounts` row, or `payouts_enabled` is false, return a new friendly error (e.g. "Set up payouts before approving requests — visit your profile to connect Stripe.") instead of approving. This is a pure additive guard clause in an existing function — it does not change `approveBooking`'s existing overlap-check or `bookings.status` update logic at all.

## 6. Checkout flow

1. `approveBooking` (existing action, modified per §5) still flips `bookings.status` to `approved` exactly as today — no new side effect here. (Checkout Session creation is deliberately **not** triggered automatically at approval time — see §6.1 for why.)

2. New Server Action `apps/web/src/lib/payments/checkout.ts`: `createCheckoutSession(bookingId: string)`.
   - Re-verifies session server-side (`supabase.auth.getUser()`), confirms caller is the booking's `renter_id` (re-fetch the booking, don't trust a client-supplied id — same convention as every other action).
   - Confirms `booking.status === 'approved'` (if not, error — can't pay for a request that isn't approved).
   - Confirms the listing's `price_unit !== 'hour'` (§4's hourly carve-out).
   - Checks for an existing `payments` row for this booking:
     - If one exists with `status === 'succeeded'`, return an error ("This booking is already paid.") — idempotency guard against a double-charge from a stale page reload.
     - If one exists with `status === 'pending'` and its Checkout Session hasn't expired (`stripe.checkout.sessions.retrieve` → check `status !== 'expired'`), reuse/return its existing URL rather than creating a duplicate Session.
     - Otherwise (no row, or the existing one expired): compute amounts via §4's helper against the listing's *current* price, create a new Stripe Checkout Session (`mode: 'payment'`, line items built from the three amounts as separate, clearly-labeled line items — "Rental", "Service fee", "HST" — `success_url`/`cancel_url` both pointing back to `/bookings/mine`), upsert the `payments` row (insert if none existed, update-in-place if replacing an expired one — using the service-role client, since this write must succeed regardless of the `payments` table's read-only-for-users RLS).
   - Returns the Checkout Session URL; the calling Client Component navigates there via `window.location.href`, same pattern as Phase 1's `PayoutsSetupButton`.

   **6.1 Why lazy (on renter's "Pay now" click), not eager (at approval time):** matches Phase 1's Account Link pattern (compute on demand), and avoids ever creating a Checkout Session the renter might never visit soon — Stripe Checkout Sessions expire after 24h by default, so an eagerly-created one could go stale before the renter even sees it. Lazy creation also makes "session expired, try again" trivial (just create a fresh one, per the bullet above) rather than needing a refresh/recreate code path bolted onto approval.

3. UI: `/bookings/mine` (existing page) gains a "Pay now" button on any booking row where `status === 'approved'` and there is no `payments` row with `status === 'succeeded'` yet — reads the `payments` table (left join from `bookings`) to decide whether to show "Pay now", "Payment pending" (a Checkout Session exists but hasn't completed), or nothing (already paid, or not yet approved). `/bookings/owner-requests` (existing page) gains a read-only "Paid" / "Awaiting payment" badge for the owner's own visibility, same join, no action button (owner can't pay on the renter's behalf).

## 7. Webhook endpoint

New route `apps/web/src/app/api/webhooks/stripe/route.ts` (Next.js Route Handler, not a Server Action — Stripe calls this directly over HTTP with its own signature header, not through the app's own session).

- Verifies the raw request body against `STRIPE_WEBHOOK_SECRET` via `stripe.webhooks.constructEvent()` — rejects (400) anything that doesn't verify. This is the only authentication this endpoint has or needs; it must never trust an unverified payload.
- Uses the **service-role** Supabase client (new `apps/web/src/lib/supabase/service.ts` if one doesn't already exist — check first) to write to `payments`, since there is no user session in a webhook request at all.
- Handles exactly these events this phase (anything else: `200 OK` with no action, per Stripe's own "acknowledge what you don't handle" guidance — never `4xx`/`5xx` an event you've simply chosen not to act on, that just causes Stripe to keep retrying it):
  - `checkout.session.completed`: look up the `payments` row by `stripe_checkout_session_id` (from the event payload), set `status = 'succeeded'`, `stripe_payment_intent_id` from the session's `payment_intent` field.
  - `checkout.session.expired`: set the `payments` row's `status = 'expired'`. Do **not** touch `bookings.status` here — an expired, unpaid Checkout Session leaves the booking `approved` with no successful payment, same "owner can cancel a stale approved booking" existing path as today (§8.3), not a new auto-cancel mechanism this phase.
- Idempotency: Stripe redelivers events; re-processing an already-`succeeded` row as `succeeded` again must be a safe no-op (just re-set the same value, or skip if already in that state) — never double-anything, there's no charge/transfer side effect in this handler regardless (Checkout already did the charging; this handler only records the result).
- Needs `export const runtime = 'nodejs'` (or equivalent) and must read the **raw** request body (not Next.js's parsed JSON) for Stripe's signature verification to succeed — this is a common, well-documented gotcha with Next.js Route Handlers and Stripe webhooks specifically; get this right the first time rather than discovering it via a failing signature check.

Register the endpoint in the Stripe Dashboard (test mode) → Developers → Webhooks, pointing at `https://rental-tool-web.vercel.app/api/webhooks/stripe` (and separately, for local testing, via the Stripe CLI's `stripe listen --forward-to localhost:PORT/api/webhooks/stripe`, which prints its own local-only signing secret — use that one for local `.env.local` testing, the Dashboard's production endpoint has a different signing secret for `STRIPE_WEBHOOK_SECRET` in Vercel).

## 8. Refunds, wired into the existing `cancelBooking`

`cancelBooking` (`apps/web/src/app/bookings/actions.ts`) already allows the renter or owner to cancel an `approved` booking (with the existing `end_date >= todayISODate()` guard). This phase adds: **if the booking has a `payments` row with `status === 'succeeded'`, issue the appropriate Stripe refund before flipping `bookings.status` to `cancelled`** (if the refund API call fails, do not cancel the booking — return an error and leave both the booking and payment untouched, so the two can never disagree with each other).

- Compute hours-until-start from `booking.start_date` and the current time (`America/Toronto`, consistent with this codebase's existing `todayISODate()`/`TARGET_MARKET_TIME_ZONE` convention — do not use a raw UTC `Date` comparison, same caution already documented elsewhere in this codebase).
- `>= 48 hours before start_date`: `stripe.refunds.create({ payment_intent, amount: undefined })` (full refund of the entire charge, including the fee/HST — the whole transaction unwinds). Set `payments.status = 'refunded'`.
- `< 48 hours before start_date`: `stripe.refunds.create({ payment_intent, amount: Math.round(payment.amount_total_cents * 0.5) })`. Set `payments.status = 'partially_refunded'`.
- These refund amounts come out of the platform's own Stripe balance (no Transfer to the owner has happened yet in this architecture — Phase 3 is what will eventually move the owner's share, and only once a booking is genuinely completed, which a cancelled-and-refunded booking by definition isn't) — so there is no owner-clawback complexity to handle this phase.
- A `pending` (never-completed) checkout has nothing to refund — cancelling such a booking is unchanged from today's behavior (no Stripe call at all).

## 9. Explicitly out of scope this phase

- Any `Transfer` to the owner's connected account — nothing in this phase pays an owner anything. That remains entirely Phase 3 (gated on `bookings.completed_at`, still unused).
- Hourly-priced listings' checkout (§4).
- Any change to `bookings.status`, its RLS, or its transition trigger (§2) — if anything in implementation seems to require touching `00000000000004_bookings.sql`'s trigger, stop and reconsider the design rather than proceeding; that would mean this spec's core risk-avoidance decision was wrong somewhere and needs a second look before writing that migration.
- Disputes/chargebacks handling (Stripe `charge.dispute.*` events) — acknowledged as a real gap (Express accounts' dispute liability sits with the platform per `payments-plan.md` §1), deferred.
- Mobile app (web-only, matching this project's existing scoping convention for new feature work).
- The GST/HST registration-threshold/deemed-platform legal question (`payments-plan.md` §3.4) — still unconfirmed by an accountant; this phase proceeds on Max's own 13%-rate decision regardless, per his explicit instruction.

## 10. Verification

- Real Stripe test-mode Checkout completion, end-to-end, using the Stripe CLI (`stripe listen --forward-to`) to actually receive and process a real `checkout.session.completed` webhook locally — not just reading the handler code. Use Stripe's documented test card `4242 4242 4242 4242` (any future expiry, any CVC) for a successful payment, and verify the `payments` row flips to `succeeded` and the UI reflects it.
- A second real run confirming a refund (both the ≥48h full-refund and <48h partial-refund paths) actually succeeds against Stripe's test mode and the `payments.status` updates correctly.
- RLS verified directly: a non-participant user cannot `select` another pair's `payments` row; no `authenticated`-role insert/update is possible at all (attempt one directly against PostgREST and confirm it's rejected).
- `tsc`/lint/`next build` clean.
