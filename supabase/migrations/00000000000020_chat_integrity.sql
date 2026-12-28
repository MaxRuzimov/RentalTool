-- Audit fixes batch 1, item 9 (docs/design/audit-fixes-batch1-spec.md):
-- chat participants could fabricate what the other person sees.
--
-- (a) messages.created_at has `default now()` but nothing stopped a client
-- INSERT from supplying its own value, letting a sender backdate a message
-- (e.g. to dodge the unread-count's `created_at > last_read_at`
-- comparison). Fix: a `before insert` trigger that unconditionally sets
-- `new.created_at := now()`, ignoring whatever the client sent.
create function public.messages_force_created_at()
returns trigger
language plpgsql
as $$
begin
  new.created_at := now();
  return new;
end;
$$;

create trigger messages_force_created_at
  before insert on public.messages
  for each row execute procedure public.messages_force_created_at();

-- (b) conversations.last_message_preview/last_message_at could be set
-- directly by either participant via a normal UPDATE — the original
-- conversations_enforce_columns trigger deliberately allowed this (see its
-- own now-superseded comment in 00000000000010_chat.sql), which the audit
-- found lets a participant show the other party fabricated preview text
-- that was never actually sent (e.g. "Deal agreed at $0"). Fix: lock these
-- two columns so they can only be changed by the existing
-- touch_conversation_on_message trigger, never by a direct client UPDATE,
-- using a transaction-local sentinel GUC the trigger sets right before its
-- own UPDATE and the column-check trigger below requires.
create or replace function public.touch_conversation_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.trusted_conversation_touch', 'true', true);
  update public.conversations
  set last_message_at = new.created_at,
      last_message_preview = left(new.body, 140)
  where id = new.conversation_id;
  return new;
end;
$$;

create or replace function public.conversations_enforce_columns()
returns trigger
language plpgsql
as $$
begin
  if new.listing_id is distinct from old.listing_id
     or new.owner_id is distinct from old.owner_id
     or new.renter_id is distinct from old.renter_id
     or new.created_at is distinct from old.created_at
  then
    raise exception 'conversations: this column may not be changed';
  end if;

  if new.owner_last_read_at is distinct from old.owner_last_read_at
     and auth.uid() <> old.owner_id
  then
    raise exception 'conversations: only the owner may change owner_last_read_at';
  end if;

  if new.renter_last_read_at is distinct from old.renter_last_read_at
     and auth.uid() <> old.renter_id
  then
    raise exception 'conversations: only the renter may change renter_last_read_at';
  end if;

  -- last_message_at/last_message_preview may now only be changed by
  -- touch_conversation_on_message (the SECURITY DEFINER trigger above),
  -- which sets this transaction-local GUC to 'true' immediately before its
  -- own UPDATE. Any direct client UPDATE attempting to change either column
  -- runs in a transaction that never set this GUC, so current_setting(...)
  -- (with missing_ok=true, defaulting to 'false' when unset) correctly
  -- rejects it.
  if (new.last_message_at is distinct from old.last_message_at
      or new.last_message_preview is distinct from old.last_message_preview)
     and coalesce(current_setting('app.trusted_conversation_touch', true), 'false') <> 'true'
  then
    raise exception 'conversations: last_message_at/last_message_preview may only be set by the system';
  end if;

  return new;
end;
$$;
