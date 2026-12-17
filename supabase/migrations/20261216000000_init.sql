-- Renewly: initial schema for cloud sync.
--
-- Sync model
--   * The app is local-first. Each device pushes changed rows and pulls rows
--     changed since its last pull.
--   * `updated_at` is set by the client when the user edits a record and is
--     used for last-write-wins: an update carrying an older `updated_at` than
--     the stored row is ignored (see `keep_newest`).
--   * `server_updated_at` is set by the server on every accepted write and is
--     the pull cursor, so device clock skew never causes rows to be skipped.
--   * Deletes are soft (`deleted_at`) so other devices learn about them.
--
-- Security
--   * Row Level Security on every table: a user can only see and change rows
--     whose user_id is their own auth.uid().
--   * No payment card data, bank credentials or receipts are stored here.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Shared trigger: last-write-wins + server cursor
-- ---------------------------------------------------------------------------

create or replace function public.keep_newest()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- Ownership can never move between users.
    if new.user_id is distinct from old.user_id then
      raise exception 'user_id cannot be changed' using errcode = '42501';
    end if;
    -- A stale write from a device that has not pulled yet: keep what we have.
    if new.updated_at < old.updated_at then
      return old;
    end if;
    -- Once deleted, a record stays deleted (a stale device cannot resurrect it).
    if old.deleted_at is not null and new.deleted_at is null then
      return old;
    end if;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per user, synced preferences
-- ---------------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  timezone text check (char_length(timezone) <= 64),
  default_reminder_offsets smallint[] not null default '{3,1}',
  reminder_hour smallint not null default 9 check (reminder_hour between 0 and 23),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default now()
);

create or replace function public.profiles_keep_newest()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id then
      raise exception 'user_id cannot be changed' using errcode = '42501';
    end if;
    if new.updated_at < old.updated_at then
      return old;
    end if;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger profiles_keep_newest
before insert or update on public.profiles
for each row execute function public.profiles_keep_newest();

alter table public.profiles enable row level security;

create policy "profiles: owner can read" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "profiles: owner can insert" on public.profiles
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "profiles: owner can update" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- subscriptions
-- ---------------------------------------------------------------------------

create table public.subscriptions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  service_id text check (char_length(service_id) <= 64),
  name text not null check (char_length(name) between 1 and 120),
  category text not null check (category in (
    'entertainment', 'music', 'productivity', 'ai', 'cloud', 'fitness',
    'education', 'news', 'gaming', 'utilities', 'other')),
  -- Money in integer minor units (cents) of `currency`. Never floats.
  amount_minor bigint not null check (amount_minor >= 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  cycle_unit text not null check (cycle_unit in ('day', 'week', 'month', 'year')),
  cycle_count smallint not null check (cycle_count between 1 and 365),
  -- Billing dates are calendar dates, not instants.
  next_date date not null,
  anchor_day smallint not null check (anchor_day between 1 and 31),
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled')),
  is_trial boolean not null default false,
  payment_method text check (char_length(payment_method) <= 40),
  notes text check (char_length(notes) <= 2000),
  url text check (char_length(url) <= 500),
  cancel_url text check (char_length(cancel_url) <= 500),
  reminder_offsets smallint[] not null default '{}',
  -- Small, append-only histories kept with the row so a subscription syncs
  -- atomically. Move to their own tables if server-side analysis needs them.
  price_history jsonb not null default '[]' check (jsonb_typeof(price_history) = 'array'),
  payments jsonb not null default '[]' check (jsonb_typeof(payments) = 'array'),
  cancellation jsonb check (cancellation is null or jsonb_typeof(cancellation) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create index subscriptions_user_cursor on public.subscriptions (user_id, server_updated_at);

create trigger subscriptions_keep_newest
before insert or update on public.subscriptions
for each row execute function public.keep_newest();

alter table public.subscriptions enable row level security;

create policy "subscriptions: owner can read" on public.subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "subscriptions: owner can insert" on public.subscriptions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "subscriptions: owner can update" on public.subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
-- No delete policy: deletes are soft, so other devices hear about them.
-- Rows are removed for real when the account is deleted (on delete cascade).

-- ---------------------------------------------------------------------------
-- Account deletion (required by the App Store; also "delete my data")
-- ---------------------------------------------------------------------------

create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- Cascades to profiles and subscriptions.
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;

-- Table privileges for the API roles (RLS still applies on top).
revoke all on public.profiles, public.subscriptions from anon;
grant select, insert, update on public.profiles, public.subscriptions to authenticated;
