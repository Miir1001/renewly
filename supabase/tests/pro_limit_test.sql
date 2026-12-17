-- Free-plan limit and Pro entitlements. Run after auth_stub.sql and the migrations.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c0', 'free@example.com'),
  ('00000000-0000-0000-0000-0000000000d0', 'pro@example.com');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), false);
end $$;

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok - %', what;
end $$;

-- Adds a subscription for the signed-in user; n picks a stable id.
create or replace function pg_temp.add(n int, status text default 'active') returns void language plpgsql as $$
begin
  insert into public.subscriptions (id, name, category, amount_minor, currency, cycle_unit, cycle_count, next_date, anchor_day, status, updated_at)
  values (('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'Sub ' || n, 'other', 100, 'USD', 'month', 1, '2027-01-01', 1, status, '2027-01-01T00:00:00Z');
end $$;

-- True when the statement is refused by the free-plan limit.
create or replace function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when sqlstate 'RNW01' then
  return true;
end $$;

create or replace function pg_temp.sub_id(n int) returns uuid language sql as $$
  select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

create or replace function pg_temp.counted() returns bigint language sql as $$
  select count(*) from public.subscriptions where deleted_at is null and status <> 'cancelled'
$$;

grant execute on all functions in schema pg_temp to authenticated, service_role;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c0');

-- A free user gets 5.
select pg_temp.add(n) from generate_series(1, 4) n;
select pg_temp.add(5, 'paused');
select pg_temp.check(pg_temp.counted() = 5, 'free user can store 5 subscriptions (paused ones count)');
select pg_temp.check(pg_temp.refused('select pg_temp.add(6)'), 'a 6th active subscription is refused');
select pg_temp.check(pg_temp.refused('select pg_temp.add(6, ''paused'')'), 'a 6th paused subscription is refused');
select pg_temp.check(pg_temp.counted() = 5, 'nothing was stored by the refused writes');

-- Cancelled subscriptions are free.
select pg_temp.add(7, 'cancelled');
select pg_temp.check(true, 'a cancelled subscription can be added at the limit');
select pg_temp.check(
  pg_temp.refused($$update public.subscriptions set status = 'active', updated_at = '2027-02-01' where id = pg_temp.sub_id(7)$$),
  'reactivating a cancelled subscription at the limit is refused');

-- Existing subscriptions stay fully usable at the limit.
update public.subscriptions set name = 'Renamed', amount_minor = 200, updated_at = '2027-02-01' where id = pg_temp.sub_id(1);
update public.subscriptions set status = 'paused', updated_at = '2027-02-02' where id = pg_temp.sub_id(2);
update public.subscriptions set status = 'active', updated_at = '2027-02-03' where id = pg_temp.sub_id(2);
insert into public.subscriptions (id, name, category, amount_minor, currency, cycle_unit, cycle_count, next_date, anchor_day, updated_at)
values (pg_temp.sub_id(3), 'Upserted', 'other', 300, 'USD', 'month', 1, '2027-01-01', 1, '2027-02-04')
on conflict (id) do update set name = excluded.name, updated_at = excluded.updated_at;
select pg_temp.check((select name from public.subscriptions where id = pg_temp.sub_id(3)) = 'Upserted',
  'editing, pausing, resuming and upserting existing subscriptions work at the limit');

-- A stale write that would reactivate is ignored by last-write-wins, not refused.
update public.subscriptions set status = 'active', updated_at = '2026-01-01' where id = pg_temp.sub_id(7);
select pg_temp.check((select status from public.subscriptions where id = pg_temp.sub_id(7)) = 'cancelled',
  'a stale reactivation is ignored without an error');

-- Several rows in one statement are counted together.
update public.subscriptions set status = 'cancelled', updated_at = '2027-03-01' where id = pg_temp.sub_id(4);
select pg_temp.check(pg_temp.refused($$
  insert into public.subscriptions (id, name, category, amount_minor, currency, cycle_unit, cycle_count, next_date, anchor_day)
  values (pg_temp.sub_id(8), 'A', 'other', 1, 'USD', 'month', 1, '2027-01-01', 1),
         (pg_temp.sub_id(9), 'B', 'other', 1, 'USD', 'month', 1, '2027-01-01', 1)$$),
  'a batch that would go over the limit is refused as a whole');
select pg_temp.check(pg_temp.counted() = 4, 'and stores none of its rows');

-- Freeing a slot (cancel or delete) makes room again.
select pg_temp.add(8);
update public.subscriptions set deleted_at = now(), updated_at = '2027-03-02' where id = pg_temp.sub_id(1);
select pg_temp.add(9);
select pg_temp.check(pg_temp.counted() = 5, 'cancelling or deleting a subscription frees a slot');

-- Users can't grant themselves Pro, or see anyone else's.
do $$ begin
  begin
    insert into public.entitlements (user_id, pro) values ('00000000-0000-0000-0000-0000000000c0', true);
    raise exception 'FAILED: a user granted themselves Pro';
  exception when insufficient_privilege then raise notice 'ok - users cannot write entitlements';
  end;
  begin
    perform public.has_pro('00000000-0000-0000-0000-0000000000d0');
    raise exception 'FAILED: has_pro is callable by users';
  exception when insufficient_privilege then raise notice 'ok - has_pro is not callable through the API';
  end;
end $$;

-- The server (service role) records entitlements.
reset role;
set role service_role;
insert into public.entitlements (user_id, pro, expires_at) values
  ('00000000-0000-0000-0000-0000000000d0', true, now() + interval '30 days'),
  ('00000000-0000-0000-0000-0000000000c0', false, null);
reset role;
set role authenticated;

select pg_temp.check((select count(*) from public.entitlements) = 1, 'a user can read only their own entitlement');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000d0');
select pg_temp.add(100 + n) from generate_series(1, 7) n;
select pg_temp.check(pg_temp.counted() = 7, 'a Pro user has no limit');
select pg_temp.check((select pro from public.entitlements) = true, 'and can read their entitlement');

-- Pro lapses on time even without a webhook.
reset role;
update public.entitlements set expires_at = now() - interval '1 minute' where user_id = '00000000-0000-0000-0000-0000000000d0';
set role authenticated;
select pg_temp.check(pg_temp.refused('select pg_temp.add(108)'), 'after Pro expires, adding is refused');
update public.subscriptions set name = 'Still editable', updated_at = '2027-04-01' where id = pg_temp.sub_id(101);
select pg_temp.check((select name from public.subscriptions where id = pg_temp.sub_id(101)) = 'Still editable',
  'but the subscriptions they already have stay editable');

reset role;
update public.entitlements set grace_until = now() + interval '3 days' where user_id = '00000000-0000-0000-0000-0000000000d0';
set role authenticated;
select pg_temp.add(108);
select pg_temp.check(true, 'Pro stays on during a billing grace period');

reset role;
update public.entitlements set expires_at = null, grace_until = null where user_id = '00000000-0000-0000-0000-0000000000d0';
set role authenticated;
select pg_temp.add(109);
select pg_temp.check(true, 'lifetime Pro (no expiry) has no limit');

reset role;
update public.entitlements set pro = false where user_id = '00000000-0000-0000-0000-0000000000d0';
set role authenticated;
select pg_temp.check(pg_temp.refused('select pg_temp.add(110)'), 'pro = false means the free limit applies');

-- Entitlements go with the account.
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000d0';
select pg_temp.check((select count(*) from public.entitlements where user_id = '00000000-0000-0000-0000-0000000000d0') = 0,
  'deleting the account deletes its entitlement');
