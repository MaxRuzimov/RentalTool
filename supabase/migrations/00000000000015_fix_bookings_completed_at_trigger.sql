-- Bug fix found during Payments Phase 3 verification (local Supabase,
-- docs/design/payments-spec-phase3.md §8): `bookings_enforce_transition`
-- (00000000000004_bookings.sql) rejects *any* UPDATE that does not also
-- change `status` -- including the release-payouts cron job's own
-- `update bookings set completed_at = now() where id = ...` (spec §5),
-- which deliberately does NOT change `status` (there is no `completed`
-- status value; an already-`approved` booking simply stays `approved`
-- forever). Confirmed directly against the local instance: even run as
-- the `service_role` Postgres role (which the cron job's
-- `createServiceClient()` actually executes as), that exact UPDATE raises
-- "bookings: approved -> approved is not a status change" every time --
-- the release-payouts job's idempotency guard (`completed_at`) could never
-- actually get set in any environment, not just locally. This contradicts
-- 00000000000014_payments_phase3.sql's own comment ("a plain nullable
-- column with no trigger guarding it") -- that assumption was wrong; this
-- migration corrects the trigger instead of re-litigating that comment.
--
-- Fix: allow exactly one additional case through the `new.status =
-- old.status` guard -- `completed_at` transitioning from null to non-null,
-- and only when the caller is the `service_role` Postgres role (the cron
-- job is the only intended writer of this column; `rolbypassrls` already
-- confirms `service_role`/`postgres` bypass *RLS policies*, but BEFORE
-- UPDATE triggers are a separate mechanism that still fires regardless of
-- that attribute, which is exactly why this needs an explicit role check
-- rather than relying on RLS bypass alone). Restricting it to
-- `current_user = 'service_role'` also closes an otherwise-real abuse
-- path: without that check, a renter or owner's own already-RLS-permitted
-- `UPDATE bookings` (via the existing renter/owner update policies, which
-- only gate row ownership, not which columns change) could set
-- `completed_at` on their own approved booking early, which would make
-- this job's eligibility query (`completed_at is null`) silently skip that
-- booking forever -- a renter could grief an owner out of a payout this
-- way. Every other guard (immutable columns, the full transition table)
-- is untouched.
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
    -- Payments Phase 3's release-payouts cron job (spec §5): the one
    -- legitimate same-status update, gated to the service-role connection
    -- only.
    if old.completed_at is null
       and new.completed_at is not null
       and current_user = 'service_role'
    then
      return new;
    end if;
    raise exception 'bookings: % -> % is not a status change', old.status, new.status;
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
