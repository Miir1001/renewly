-- Renewly: the free plan's subscription limit, enforced by the database.
--
-- The app already stops free users at 5 active subscriptions. This makes the
-- server enforce the same rule, so a modified or out-of-date client can't
-- store more.
--
-- Who has Pro
--   * `entitlements` mirrors the user's RevenueCat `pro` entitlement. Only the
--     server writes it: the `revenuecat-webhook` and `refresh-entitlement`
--     Edge Functions, with the service role. Users can read their own row.
--   * Expiry is checked against the clock, so Pro lapses on time even if the
--     expiration webhook is late or lost.
--
-- What counts
--   * Active and paused subscriptions that aren't deleted, as in the app
--     (`FREE_SUBSCRIPTION_LIMIT` in src/lib/types.ts). Cancelled ones are free.
--   * Only writes that add one are checked: inserting an active or paused row,
--     or reactivating a cancelled one. Editing, pausing, cancelling and
--     deleting always work, so someone whose Pro lapsed keeps full use of the
--     subscriptions they already have.

-- ---------------------------------------------------------------------------
-- entitlements
-- ---------------------------------------------------------------------------

create table public.entitlements (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- RevenueCat lists the `pro` entitlement. Whether it is current depends on the dates below.
  pro boolean not null default false,
  -- Null while pro: lifetime access.
  expires_at timestamptz,
  -- The store is retrying a failed renewal; Pro stays on until then.
  grace_until timestamptz,
  product_id text check (char_length(product_id) <= 200),
  store text check (char_length(store) <= 40),
  refreshed_at timestamptz not null default now()
);

alter table public.entitlements enable row level security;

create policy "entitlements: owner can read" on public.entitlements
  for select to authenticated using (user_id = (select auth.uid()));
-- No insert/update/delete policies: users can't grant themselves Pro.

revoke all on public.entitlements from anon, authenticated;
grant select on public.entitlements to authenticated;
grant select, insert, update, delete on public.entitlements to service_role;

-- ---------------------------------------------------------------------------
-- has_pro: is the entitlement active right now?
-- ---------------------------------------------------------------------------

create or replace function public.has_pro(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select e.pro and (
        e.expires_at is null
        or e.expires_at > now()
        or e.grace_until > now()
      )
     from public.entitlements e
     where e.user_id = uid),
    false);
$$;

-- Internal: callable by the trigger below, not by API users (it would tell
-- anyone whether another user has Pro).
revoke all on function public.has_pro(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The limit
-- ---------------------------------------------------------------------------

create or replace function public.enforce_free_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  free_limit constant int := 5; -- keep in step with FREE_SUBSCRIPTION_LIMIT in the app
  counted int;
begin
  -- Rows that don't count: nothing to check.
  if new.deleted_at is not null or new.status = 'cancelled' then
    return null;
  end if;
  -- Already counted before this write (an edit, or a pause).
  if tg_op = 'UPDATE' and old.deleted_at is null and old.status <> 'cancelled' then
    return null;
  end if;

  -- One check at a time per user, so two devices adding at once can't both
  -- squeeze in under the limit. Held until the transaction ends.
  perform pg_advisory_xact_lock(hashtextextended('renewly.free_limit:' || new.user_id::text, 0));

  if public.has_pro(new.user_id) then
    return null;
  end if;

  -- This is an AFTER trigger, so the count includes this row and every other
  -- row written by the same statement.
  select count(*) into counted
  from public.subscriptions s
  where s.user_id = new.user_id
    and s.deleted_at is null
    and s.status <> 'cancelled';

  if counted > free_limit then
    raise exception 'free_plan_limit: the free plan allows % active subscriptions', free_limit
      using errcode = 'RNW01', hint = 'Upgrade to Renewly Pro to add more.';
  end if;
  return null;
end;
$$;

revoke all on function public.enforce_free_limit() from public, anon, authenticated;

-- AFTER, so it sees the row as `keep_newest` left it (a stale write is ignored
-- there and must not be counted here). On an upsert that hits an existing row,
-- only the UPDATE trigger fires.
create trigger subscriptions_free_limit
after insert or update on public.subscriptions
for each row execute function public.enforce_free_limit();
