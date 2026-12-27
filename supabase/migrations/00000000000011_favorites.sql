-- M22: saved/favorite listings — lets a logged-in renter bookmark a
-- listing to revisit later (spec: a heart/bookmark toggle on the browse
-- card + detail page, plus a "/favorites" page listing them). Standalone
-- join table; no new column on `listings` or `profiles`.

create table public.favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- One favorite per (user, listing) — a second toggle-on just no-ops
  -- against the existing row rather than creating a duplicate. This
  -- composite key also serves as the lookup index for "is this listing
  -- favorited by me" and for cascade-deleting a user's/listing's favorites.
  primary key (user_id, listing_id)
);

-- Serves "remove this listing's favorite rows" when a listing itself is
-- deleted (handled automatically by the FK's `on delete cascade` above —
-- this index just makes that cascade, and any future "N users favorited
-- this listing" read, cheap rather than a sequential scan).
create index favorites_listing_id_idx on public.favorites (listing_id);

alter table public.favorites enable row level security;

-- Select: a user can only ever see their own favorites — unlike listings/
-- reviews there is no "anyone can view published ..." counterpart here;
-- favoriting is private, not a public signal on the listing.
create policy "Users can view their own favorites"
  on public.favorites for select
  using (auth.uid() = user_id);

-- Insert: user_id must be the authenticated caller, never client-supplied
-- (same convention as every other *_id column across this codebase's
-- tables). No check against `listings.status`/ownership here — a listing's
-- own owner favoriting their own (or anyone else's) listing is harmless
-- and not worth blocking server-side (spec), it's simply not surfaced as a
-- useful UI action for the owner's own listings.
create policy "Users can add their own favorites"
  on public.favorites for insert
  with check (auth.uid() = user_id);

-- Delete: a user can only remove their own favorite rows.
create policy "Users can remove their own favorites"
  on public.favorites for delete
  using (auth.uid() = user_id);

-- No update policy — a favorite is a pure existence marker (toggled via
-- insert/delete, same as a join-table "like"), there is no mutable column
-- to update.
