-- Account deletion spec (docs/design/account-deletion-spec.md): nullable,
-- no default, record-keeping/audit column only. Deletion never deletes or
-- cascades `auth.users`/`profiles` (see spec's "core constraint") — instead
-- the row is anonymized in place and this timestamp is set, while the
-- `auth.users` row is banned via Supabase's admin API. Not currently read by
-- any RLS policy or function.
alter table public.profiles
  add column deleted_at timestamptz;
