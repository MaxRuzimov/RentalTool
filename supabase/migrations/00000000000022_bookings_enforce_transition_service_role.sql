-- Audit fixes batch 1, item 8 (docs/design/audit-fixes-batch1-spec.md):
-- `cancelBookingCore` (apps/web/src/lib/bookings/cancelBookingCore.ts) is a
-- plain function that takes an already-authenticated `userId` (not a live
-- session/JWT) so it's callable both from the existing cookie-session
-- Server Action and from the new bearer-token Route Handler
-- (/api/bookings/[id]/cancel) that mobile's cancelBooking now calls. It
-- therefore has no live user JWT to perform the final
-- `bookings.status = 'cancelled'` UPDATE as, and must use the service-role
-- client for every read/write in this flow.
--
-- `bookings_enforce_transition` (00000000000004_bookings.sql) determines
-- transition legality via `auth.uid()`/`exists(... l.owner_id = auth.uid())`
-- — a service-role request carries no `sub` claim at all, so `auth.uid()`
-- is null and every one of that trigger's branches would evaluate false,
-- rejecting the transition outright even though cancelBookingCore has
-- already independently verified (in application code, using the real
-- `userId`) that the caller is the booking's renter or the listing's owner,
-- and has already independently verified the same transition-legality rules
-- that trigger enforces (pending -> cancelled only by the renter; approved
-- -> cancelled by either party, only while not already ended/transferred).
--
-- Fix: add a service-role bypass branch, scoped to exactly the one
-- transition shape cancelBookingCore ever performs (pending|approved ->
-- cancelled) — this is not a blanket "service role can do anything" hole;
-- a service-role caller attempting any other transition (e.g. -> approved)
-- is still rejected. `auth.role()` is a standard Supabase helper reading
-- the JWT's own `role` claim, which for the service-role key is always
-- literally `'service_role'` — a claim only ever set by Supabase's own
-- service-role JWT, never forgeable by an anon/authenticated client, same
-- trust boundary every other service-role-only write in this codebase
-- (payments, booking_pickup_pins) already relies on.
--
-- Code-review fix: the first version of this migration's `create or
-- replace` was written directly off 00000000000004's original function body
-- and silently dropped 00000000000015's own same-status carve-out for the
-- release-payouts cron job's `completed_at` null->non-null write (status
-- unchanged) — that carve-out is restored below, alongside this migration's
-- new service-role cancellation carve-out. Without it, every payout release
-- (Phase 3's cron AND Phase 4's instant pickup-PIN release) would silently
-- fail to ever mark a booking `completed_at`, forever re-queuing it.
create or replace function public.bookings_enforce_transition()
returns trigger
language plpgsql
as $$
declare
  caller_is_owner boolean;
begin
  if new.listing_id is distinct from old.listing_id
     or new.renter_id is distinct from old.renter_id
     or new.start_date is distinct from old.start_date
     or new.end_date is distinct from old.end_date
     or new.created_at is distinct from old.created_at
  then
    raise exception 'bookings: only status may be changed by an update';
  end if;

  if new.status = old.status then
    -- Payments Phase 3's release-payouts cron job (00000000000015): the one
    -- legitimate same-status update, gated to the service-role connection.
    if old.completed_at is null
       and new.completed_at is not null
       and current_user = 'service_role'
    then
      return new;
    end if;
    raise exception 'bookings: % -> % is not a status change', old.status, new.status;
  end if;

  if auth.role() = 'service_role' then
    if old.status in ('pending', 'approved') and new.status = 'cancelled' then
      return new;
    else
      raise exception 'bookings: % -> % is not a valid transition for this caller', old.status, new.status;
    end if;
  end if;

  caller_is_owner := exists (
    select 1 from public.listings l
    where l.id = old.listing_id and l.owner_id = auth.uid()
  );

  if old.status = 'pending' and new.status = 'approved' and caller_is_owner then
    return new;
  elsif old.status = 'pending' and new.status = 'declined' and caller_is_owner then
    return new;
  elsif old.status = 'pending' and new.status = 'cancelled' and auth.uid() = old.renter_id then
    return new;
  elsif old.status = 'approved' and new.status = 'cancelled'
    and (auth.uid() = old.renter_id or caller_is_owner) then
    return new;
  else
    raise exception 'bookings: % -> % is not a valid transition for this caller', old.status, new.status;
  end if;
end;
$$;
