-- Payments Phase 4 (docs/design/payments-spec-phase4.md): pickup-PIN
-- confirmation, instant payout release. Does NOT touch `bookings.status`,
-- its CHECK constraint, or the bookings_enforce_transition trigger in
-- 00000000000004_bookings.sql (standing constraint across every payments
-- phase) — the PIN and its attempt counter live entirely on this new,
-- separate table instead.

-- ---------------------------------------------------------------------------
-- Why not a `payments`/`bookings` column read by RLS (spec §2):
--
-- The whole point of the PIN is that only the renter can ever see the real
-- value. `payments_select_participant` (00000000000013_payments_phase2.sql)
-- already lets *either* party read every column of a booking's `payments`
-- row — if the PIN lived there, a dishonest owner could just read it off
-- their own dashboard and self-confirm a payout without the renter ever
-- physically handing anything over. This table is RLS-enabled with zero
-- policies for `authenticated`/`anon` (stricter than `payments`, which at
-- least has a read policy) — every access goes through either the
-- service-role client (webhook: generate; confirmPickup: compare/increment)
-- or the one narrow `booking_pickup_pin()` function below (renter: reveal).
create table public.booking_pickup_pins (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  pin text not null,
  attempts integer not null default 0,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.booking_pickup_pins enable row level security;

-- Deliberately no select/insert/update/delete policy at all for
-- `authenticated`/`anon` — see the comment above. Service-role writes bypass
-- RLS entirely; renter reads go through booking_pickup_pin() below instead.

-- ---------------------------------------------------------------------------
-- Renter-only PIN reveal (spec §2) — mirrors booking_contact()'s exact shape
-- (00000000000004_bookings.sql): a SECURITY DEFINER function re-deriving its
-- own permission check, rather than a table-level RLS policy, scoped even
-- tighter than booking_contact (reveal only to the renter, no owner branch
-- at all — unlike booking_contact, which deliberately reveals to either
-- party).
create function public.booking_pickup_pin(booking_id uuid)
returns text
language sql
security definer
set search_path = public
stable
as $$
  select pin.pin
  from public.bookings b
  join public.payments p on p.booking_id = b.id
  join public.booking_pickup_pins pin on pin.booking_id = b.id
  where b.id = booking_pickup_pin.booking_id
    and b.renter_id = auth.uid()
    and p.status = 'succeeded';
$$;

grant execute on function public.booking_pickup_pin(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Atomic attempt increment (code review finding on confirmPickup's lockout
-- check): a plain "read attempts, then update attempts+1" from application
-- code is a non-atomic read-then-write — concurrent wrong-PIN submissions
-- (e.g. a dishonest owner scripting parallel requests) could all read the
-- same stale `attempts` value and all write the same `+1` result, letting an
-- attacker spend many real guesses per unit of counter advancement and
-- meaningfully loosening the 5-attempt bound. A single `UPDATE ... RETURNING`
-- is atomic (row-locked) in Postgres, so doing the increment-and-check here
-- in one statement closes that race entirely. Returns the attempts value
-- *after* incrementing only when the row still had attempts < max_attempts;
-- returns null (no row matched) when the lockout had already been reached,
-- so the caller can tell "locked out" apart from "incremented".
create function public.increment_pickup_pin_attempt(p_booking_id uuid, p_max_attempts int)
returns int
language sql
security definer
set search_path = public
as $$
  update public.booking_pickup_pins
  set attempts = attempts + 1
  where booking_id = p_booking_id
    and attempts < p_max_attempts
  returning attempts;
$$;

-- Only the service-role client calls this (confirmPickup runs with it
-- throughout, same as every other booking_pickup_pins access). PostgreSQL
-- grants EXECUTE on a new function to PUBLIC by default — explicitly revoke
-- that and grant only to service_role, so authenticated/anon can't call this
-- directly (unlike booking_pickup_pin() above, which is deliberately
-- renter-callable and granted to authenticated).
revoke execute on function public.increment_pickup_pin_attempt(uuid, int) from public;
grant execute on function public.increment_pickup_pin_attempt(uuid, int) to service_role;
