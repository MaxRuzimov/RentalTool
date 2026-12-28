-- Payments Phase 1 (docs/design/payments-spec.md): schema-only slice ahead
-- of real money movement. Two independent pieces:
--
--   1. `stripe_accounts` — per-owner Stripe Connect Express account
--      linkage, populated by the owner-onboarding Server Action
--      (apps/web/src/lib/payments/actions.ts). No charge/transfer logic
--      reads or writes this table yet — that's a later phase.
--   2. `bookings.completed_at` — a "rental is over" signal that nothing
--      sets yet (no trigger, no UI this phase). Added now so the payout-
--      release phase that needs it doesn't require a second migration.
--
-- Spec §5 is explicit that no PaymentIntent/charge/Transfer/webhook code
-- exists yet — this migration is deliberately the last schema-only
-- migration before real money logic begins.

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

-- Reuses the existing set_updated_at() trigger helper (defined in
-- 00000000000001_init_profiles.sql) so `updated_at` stays accurate across
-- the onboarding-return refresh (spec §3.2) without hand-rolling it here.
create trigger stripe_accounts_set_updated_at
  before update on public.stripe_accounts
  for each row execute function public.set_updated_at();

-- "Rental completed" signal (spec §4) — not set anywhere yet this phase.
alter table public.bookings
  add column completed_at timestamptz;
