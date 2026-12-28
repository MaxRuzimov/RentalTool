-- Audit fixes batch 1, item 2 (docs/design/audit-fixes-batch1-spec.md):
-- overlap protection on `bookings` was purely application-level
-- (approveBooking's checkpoint-2 re-check, booking_has_approved_overlap) —
-- a genuine read-then-write race: two approveBooking calls on two different
-- `pending` requests for overlapping dates on the same listing, fired close
-- enough together, can both pass the check before either UPDATE lands, and
-- both committing leaves two overlapping `approved` bookings.
--
-- Fix: a real DB-level exclusion constraint. `approveBooking`'s own
-- `UPDATE ... set status = 'approved'` now also fails at the DB level (not
-- just the application race) if it ever races past its own
-- application-level check — apps/web/src/app/bookings/actions.ts catches
-- the resulting Postgres exclusion-violation (error code 23P01) and
-- surfaces the existing COPY.conflictAtApproval copy instead of a raw DB
-- error (see that file's approveBooking for the catch).
create extension if not exists btree_gist;

alter table public.bookings
  add constraint bookings_no_overlapping_approved
  exclude using gist (
    listing_id with =,
    daterange(start_date, end_date, '[]') with &&
  )
  where (status = 'approved');
