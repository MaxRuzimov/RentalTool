-- Audit fixes batch 1, item 1 (docs/design/audit-fixes-batch1-spec.md):
-- a booking could previously be INSERTed directly as `approved` (or with a
-- past start_date, or against an unpublished/own listing) — the INSERT RLS
-- policy ("Renters can insert their own bookings" in
-- 00000000000004_bookings.sql) only checks `auth.uid() = renter_id`, and
-- `bookings_enforce_transition` only runs `before update`, never `before
-- insert`. A hand-built REST call using the public anon key could insert a
-- row that immediately (a) unlocks booking_contact()'s phone reveal, (b)
-- satisfies the review INSERT policy for a fake review, (c) blocks a
-- competitor's calendar via booking_has_approved_overlap.
--
-- Fix: a new `before insert` trigger, separate from the existing
-- `bookings_enforce_transition` (which only needs to keep covering
-- updates — touching it would risk its own well-tested transition table).
--
-- Deliberately a trigger, not a table CHECK, for the start_date rule: a
-- CHECK re-evaluates on every UPDATE too, and would start rejecting
-- legitimate status transitions (e.g. approving/declining/cancelling) once
-- real time simply advances past an existing booking's start_date. A
-- `before insert` trigger only ever fires once, at creation — exactly the
-- "no past-date bookings at request time" rule createBookingRequest already
-- enforces client-side (00000000000004's own comment on
-- bookings_date_range_check), now also enforced at the DB layer.
-- SECURITY DEFINER (same rationale as booking_has_approved_overlap in
-- 00000000000004_bookings.sql): the "Anyone can view published listings"
-- RLS policy only lets a non-owner caller see *published* listings, so a
-- plain-rights trigger attempting to look up an unpublished (or someone
-- else's unpublished) listing by id would see no row at all and
-- misreport "listing does not exist" instead of the more accurate
-- "listing is not published" — this trigger needs to see the real row
-- regardless of the inserting caller's own RLS visibility of it, purely to
-- report which specific rule rejected the insert.
create function public.bookings_enforce_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_listing record;
begin
  if new.status <> 'pending' then
    raise exception 'bookings: a new booking request must be inserted as pending';
  end if;

  if new.completed_at is not null then
    raise exception 'bookings: a new booking request cannot already be completed';
  end if;

  if new.start_date < current_date then
    raise exception 'bookings: start date cannot be in the past';
  end if;

  select l.status, l.owner_id into target_listing
  from public.listings l
  where l.id = new.listing_id;

  if target_listing is null then
    raise exception 'bookings: listing does not exist';
  end if;

  if target_listing.status <> 'published' then
    raise exception 'bookings: listing is not published';
  end if;

  if target_listing.owner_id = new.renter_id then
    raise exception 'bookings: cannot book your own listing';
  end if;

  return new;
end;
$$;

create trigger bookings_enforce_insert
  before insert on public.bookings
  for each row execute procedure public.bookings_enforce_insert();
