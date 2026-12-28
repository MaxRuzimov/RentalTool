-- Payments Phase 3 (docs/design/payments-spec-phase3.md): owner payout
-- release via Stripe Transfer. Purely additive to the `payments` table from
-- 00000000000013_payments_phase2.sql — does NOT touch `bookings.status`,
-- its CHECK constraint, or the bookings_enforce_transition trigger in
-- 00000000000004_bookings.sql (standing constraint across all 3 payments
-- phases). `bookings.completed_at` (added schema-only in
-- 00000000000012_payments.sql) is a plain nullable column with no trigger
-- guarding it, so the cron job writes it directly via the service-role
-- client (spec §5) — this migration doesn't need to touch it at all.

-- `source_transaction` (spec §4) needs the Checkout Session's resulting
-- charge id, which Phase 2 never stored (only stripe_payment_intent_id).
alter table public.payments add column stripe_charge_id text;

-- Traceability for the Transfer itself (spec §5), set once
-- stripe.transfers.create() succeeds.
alter table public.payments add column stripe_transfer_id text;

-- Widen the status CHECK to add the new terminal 'transferred' value (spec
-- §5). The original constraint was an inline column-level `check (...)`
-- (00000000000013_payments_phase2.sql), so Postgres auto-named it rather
-- than this migration choosing the name — look it up by definition instead
-- of hardcoding the assumed `payments_status_check` default name, so this
-- migration doesn't silently no-op (and leave the old, narrower constraint
-- in place) if that assumption is ever wrong.
do $$
declare
  existing_constraint_name text;
begin
  select conname into existing_constraint_name
  from pg_constraint
  where conrelid = 'public.payments'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%status%succeeded%';

  if existing_constraint_name is not null then
    execute format('alter table public.payments drop constraint %I', existing_constraint_name);
  end if;
end $$;

alter table public.payments
  add constraint payments_status_check
  check (status in ('pending', 'succeeded', 'expired', 'refunded', 'partially_refunded', 'transferred'));

-- No RLS change needed: `payments_select_participant` (Phase 2) already
-- lets either party read these two new columns, and there is still no
-- authenticated/anon write policy at all — only the service-role cron job
-- (and the webhook, for stripe_charge_id) ever write them, same as every
-- other `payments` column.
