# Payments — Implementation Spec (Phase 1: schema + owner payout onboarding)

Builds on `docs/design/payments-plan.md` (business/regulatory context, already written). That document's open business questions (§3) are now resolved by Max:

| Question | Decision |
|---|---|
| Commission | 12% platform fee per booking |
| Damage deposit | None — no deposit hold/capture lifecycle |
| Refund, cancelled >48h before start | Full refund |
| Refund, cancelled <48h before start | 50% refund |
| Payout timing | Held by Stripe until the rental period ends, not released on payment |
| Tax | 13% HST charged on the platform's own commission (Ontario rate; Max's own call, not an accountant's sign-off — flagged for later confirmation in `payments-plan.md` §3.4) |

## Architecture consequence of "payout held until rental ends"

`payments-plan.md` §1 recommended **destination charges** as the default Connect pattern. Destination charges transfer the owner's share to their connected account *as part of the charge itself* — the only thing delayable afterward is the connected account's own payout-to-bank schedule, which is an account-wide setting, not a per-booking one. That doesn't fit "hold until rental ends" per booking.

**Decision for this spec: use separate charges and transfers instead.** The renter's payment is charged to the *platform's own* Stripe balance (not routed to the connected account immediately); a separate `Transfer` to the owner's connected account is created later, once a booking is marked completed. This is Stripe's documented pattern for exactly this "hold funds, release on a condition" shape. Consequence: there is no existing signal in the schema for "a rental is over" (`payments-plan.md` §3.5 flagged this) — this spec adds one (§4 below).

## 1. Scope of this phase

This phase ships **schema + owner Stripe Connect onboarding only** — no charge/checkout flow yet, no webhook yet, no money moves. Rationale: nothing else can be built or tested meaningfully until an owner can actually have a connected payout account, and this phase has zero money-correctness risk (no PaymentIntents, no transfers), making it a safe, isolated first slice. Checkout/webhook/payout-release are later phases, scoped separately once this lands.

## 2. Schema additions

New migration `supabase/migrations/00000000000012_payments.sql`:

```sql
-- Per-owner Stripe Connect Express account linkage.
create table public.stripe_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  stripe_account_id text not null unique,
  payouts_enabled boolean not null default false,
  details_submitted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.stripe_accounts enable row level security;

-- Owner can see/manage only their own row. No public/anon access — this is
-- not listing-facing data.
create policy "stripe_accounts_select_own" on public.stripe_accounts
  for select using (auth.uid() = user_id);

create policy "stripe_accounts_insert_own" on public.stripe_accounts
  for insert with check (auth.uid() = user_id);

create policy "stripe_accounts_update_own" on public.stripe_accounts
  for update using (auth.uid() = user_id);

-- No delete policy — deliberately: disconnecting Stripe is out of scope
-- this phase (same "no destructive path built until needed" convention as
-- elsewhere in this schema).
```

`payouts_enabled`/`details_submitted` mirror Stripe's own `Account` object fields (`charges_enabled`/`payouts_enabled`/`details_submitted`) — do not hand-roll a separate "is this owner ready" status; these two booleans, refreshed from Stripe's response after onboarding redirect (and later, from account.updated webhooks once webhooks exist), are the source of truth.

## 3. Owner onboarding flow (what gets built this phase)

1. New Server Action `apps/web/src/lib/payments/actions.ts`: `createStripeConnectOnboardingLink()`.
   - Re-verifies the session server-side (same convention as every other action in this codebase — never trust a client-supplied user id).
   - If no `stripe_accounts` row exists for this user, creates one via Stripe's `accounts.create({ type: 'express', country: 'CA', email: user.email })`, inserts the row (`payouts_enabled`/`details_submitted` default false).
   - Creates an Account Link (`accountLinks.create({ account: stripe_account_id, type: 'account_onboarding', refresh_url, return_url })`) and returns its URL.
   - `refresh_url`/`return_url` both point back to a new page (§3.2) — Stripe's own hosted onboarding does all identity/bank-detail collection; nothing is built in-house for that.

2. New page `apps/web/src/app/profile/payouts/page.tsx` (linked from the existing `/profile` page, not from the main header nav — this is an owner-only settings surface, not a primary nav item):
   - If no `stripe_accounts` row, or `details_submitted` is false: shows a short explanation + a "Set up payouts" button that calls the Server Action and redirects to the returned Stripe-hosted URL.
   - On return from Stripe (`return_url` hits this same page with no special query param needed — just re-render), re-fetch the account from Stripe (`accounts.retrieve`) and update the `stripe_accounts` row's `payouts_enabled`/`details_submitted` from the live Stripe response before rendering (webhooks aren't built yet this phase, so this on-return refresh is the only way the row gets updated).
   - If `payouts_enabled` is true: shows a simple "Payouts are set up" confirmation, no further action.

3. No change to the booking/listing flow yet — an owner without payouts enabled can still list and receive booking requests exactly as today; payouts being unset only matters once checkout (a later phase) exists, at which point a listing from a payouts-ineligible owner should be blocked from booking (not in this phase's scope to build that gate yet, but flagging it so the next phase doesn't skip it).

## 4. "Rental completed" signal (new, needed for later payout-release phase — not built this phase, scoped here so the schema doesn't need a second migration later)

Add `completed_at timestamptz` to `public.bookings` (nullable) in the same migration. Deliberately not setting it anywhere yet this phase — no trigger, no UI, no automatic logic. The next phase (payout release) will decide the actual mechanism (likely a daily scheduled check: any `approved` booking whose `end_date` has passed and has no open dispute gets `completed_at` set, which then triggers the deferred Transfer) — specified here only so the column exists ahead of time and this phase's migration is the last schema-only migration before real money logic begins.

## 5. Explicitly out of scope this phase

- Any PaymentIntent, charge, or Transfer — no money moves anywhere in this phase.
- Webhook endpoint (needed starting next phase, not this one).
- Blocking bookings/checkout on `payouts_enabled` (no checkout exists yet to block).
- Refund logic, the 48-hour cancellation-window calculation, HST calculation — all next-phase, once a charge exists to refund.
- Mobile app (web-only, matching this project's existing payments-plan.md scoping convention for new feature work until web is proven).

## 6. Verification for this phase

- Real Stripe test-mode onboarding flow completed end-to-end against the sandbox account (Stripe's test mode provides fake identity/bank-detail autofill specifically for this — use it, don't skip to "looks right in code").
- RLS verified: a second test user cannot see or modify another user's `stripe_accounts` row (same verification pattern as `favorites`/`chat`).
- `tsc`/lint/`next build` clean.
