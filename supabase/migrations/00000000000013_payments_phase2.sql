-- Payments Phase 2 (docs/design/payments-spec-phase2.md): checkout,
-- webhook-driven status updates, refunds.
--
-- Deliberately does NOT touch 00000000000004_bookings.sql's
-- `bookings_enforce_transition` trigger, `bookings.status`'s CHECK
-- constraint, or any of its RLS policies (spec §2) — payment state lives
-- entirely in this new, separate `payments` table instead, owned
-- exclusively by server-side code running with the service-role key (the
-- webhook handler and createCheckoutSession's upsert). No `authenticated`-
-- or `anon`-role RLS policy below ever permits an insert/update/delete —
-- read-only for end users, full stop (spec §3's own description of this
-- table's RLS shape).

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id text unique,
  -- All amounts in cents (Stripe's own convention) to avoid float rounding
  -- entirely. Snapshotted at Checkout Session creation time, not re-derived
  -- later — a listing's price can change after a historical booking
  -- (payments-plan.md §4.1).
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
