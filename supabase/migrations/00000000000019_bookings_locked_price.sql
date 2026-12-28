-- Audit fixes batch 1, item 3 (docs/design/audit-fixes-batch1-spec.md):
-- checkout.ts previously read price_amount/price_unit live off `listings`
-- at checkout time, not at booking-request time — an owner could approve a
-- request priced at the listing's price *today*, then edit the listing's
-- price before the renter pays, and the renter would be charged whatever
-- the listing's price is *at checkout*, not what they originally requested.
--
-- Fix: lock the price onto the booking at request-creation time (simpler
-- than locking at approval time, and means the renter always sees/pays
-- exactly what they originally asked for). Both columns nullable: existing
-- historical bookings created before this migration simply have no locked
-- price and checkout.ts falls back to the live `listings` value for them.
alter table public.bookings
  add column locked_price_amount numeric(10, 2),
  add column locked_price_unit text;
