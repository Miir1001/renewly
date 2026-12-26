-- Usage allowances, entitlement status, purchase history and paywall events.
-- Run after auth_stub.sql and the migrations.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e0', 'free2@example.com'),
  ('00000000-0000-0000-0000-0000000000f0', 'pro2@example.com');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), false);
end $$;

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok - %', what;
end $$;

-- The SQLSTATE a statement fails with, or null when it succeeds.
create or replace function pg_temp.fails(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate;
end $$;

grant execute on all functions in schema pg_temp to authenticated, service_role;

-- Pro for the second user, written as the Edge Functions do.
set role service_role;
insert into public.entitlements (user_id, pro, expires_at, product_id, store, period_type, will_renew)
values ('00000000-0000-0000-0000-0000000000f0', true, now() + interval '7 days', 'renewly_pro_annual', 'app_store', 'trial', true);
reset role;

-- ---------------------------------------------------------------------------
-- Allowances
-- ---------------------------------------------------------------------------

set role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e0');
select pg_temp.check(pg_temp.fails('select public.consume_feature(''ai_advisor'')') = 'RNW02', 'free user: AI Advisor needs Pro');
select pg_temp.check(pg_temp.fails('select public.consume_feature(''receipt_scanner'')') = 'RNW02', 'free user: receipt scanning needs Pro');
select pg_temp.check((select count(*) from public.feature_usage) = 0, 'free user: nothing was counted');
select pg_temp.check(
  (select bool_and(allowance = 0) from public.feature_usage_summary()),
  'free user: summary shows no allowance');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000f0');
select pg_temp.check(public.consume_feature('ai_advisor') = 29, 'Pro (trial): first AI use leaves 29');
select pg_temp.check(public.consume_feature('ai_advisor', 28) = 1, 'Pro: 28 more leaves 1');
select pg_temp.check(pg_temp.fails('select public.consume_feature(''ai_advisor'', 2)') = 'RNW03', 'Pro: going over the allowance is refused');
select pg_temp.check(public.consume_feature('ai_advisor') = 0, 'Pro: the last use still fits');
select pg_temp.check(pg_temp.fails('select public.consume_feature(''ai_advisor'')') = 'RNW03', 'Pro: the 31st AI use is refused');
select pg_temp.check(pg_temp.fails('select public.consume_feature(''receipt_scanner'', 11)') = 'RNW03', 'Pro: 11 scans at once are refused');
select pg_temp.check(public.consume_feature('receipt_scanner', 10) = 0, 'Pro: 10 scans fit');
select pg_temp.check(pg_temp.fails('select public.consume_feature(''crypto_mining'')') = '22023', 'unknown features are refused');
select pg_temp.check(pg_temp.fails('select public.consume_feature(''ai_advisor'', 0)') = '22023', 'amount must be positive');
select pg_temp.check(
  (select used = 30 and allowance = 30 and resets_on > current_date from public.feature_usage_summary() where feature = 'ai_advisor'),
  'summary shows 30 of 30 AI uses and the reset date');
select pg_temp.check(pg_temp.fails('insert into public.feature_usage values (auth.uid(), ''ai_advisor'', ''2000-01-01'', 0)') = '42501', 'users can''t write usage directly');
select pg_temp.check(pg_temp.fails('update public.feature_usage set used = 0') = '42501', 'users can''t reset their usage');

-- Other users' usage is invisible.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e0');
select pg_temp.check((select count(*) from public.feature_usage) = 0, 'usage of other users is not visible');

-- Signed out.
select pg_temp.as_user(null);
select pg_temp.check(pg_temp.fails('select public.consume_feature(''ai_advisor'')') = '42501', 'signed-out callers are refused');
reset role;

set role anon;
select pg_temp.check(pg_temp.fails('select public.consume_feature(''ai_advisor'')') = '42501', 'anon can''t call consume_feature');
reset role;

-- Last month's usage doesn't count against this month.
update public.feature_usage set period_start = (period_start - interval '1 month')::date
where user_id = '00000000-0000-0000-0000-0000000000f0' and feature = 'ai_advisor';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f0');
select pg_temp.check(public.consume_feature('ai_advisor') = 29, 'a new month starts a fresh allowance');
reset role;

-- When Pro lapses, the allowance goes.
update public.entitlements set expires_at = now() - interval '1 day' where user_id = '00000000-0000-0000-0000-0000000000f0';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f0');
select pg_temp.check(pg_temp.fails('select public.consume_feature(''ai_advisor'')') = 'RNW02', 'expired Pro: AI Advisor needs Pro again');
reset role;

-- ---------------------------------------------------------------------------
-- entitlement_status
-- ---------------------------------------------------------------------------

create or replace function pg_temp.status_of(pro boolean, expires interval, grace interval, period text, renew boolean, billing boolean)
returns text language sql as $$
  select public.entitlement_status(row(
    '00000000-0000-0000-0000-0000000000f0'::uuid, pro, now() + expires, now() + grace, null, null, now(),
    period, renew, case when billing then now() end)::public.entitlements)
$$;

select pg_temp.check(pg_temp.status_of(false, null, null, null, false, false) = 'none', 'status: none');
select pg_temp.check(pg_temp.status_of(true, '7 days', null, 'trial', true, false) = 'trial', 'status: trial');
select pg_temp.check(pg_temp.status_of(true, '1 year', null, 'normal', true, false) = 'active', 'status: active');
select pg_temp.check(pg_temp.status_of(true, '1 year', null, 'normal', false, false) = 'cancelled', 'status: cancelled but not expired');
select pg_temp.check(pg_temp.status_of(true, '-1 day', '5 days', 'normal', true, true) = 'grace', 'status: grace period');
select pg_temp.check(pg_temp.status_of(true, '-1 day', null, 'normal', false, false) = 'expired', 'status: expired');

-- ---------------------------------------------------------------------------
-- purchase_events and paywall_events
-- ---------------------------------------------------------------------------

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e0');
select pg_temp.check(pg_temp.fails('select * from public.purchase_events') = '42501', 'users can''t read purchase history');
select pg_temp.check(
  pg_temp.fails('insert into public.purchase_events (id, type, event_at) values (''x'', ''RENEWAL'', now())') = '42501',
  'users can''t write purchase history');

insert into public.paywall_events (trigger, action, plan) values ('ai_advisor', 'view', null), ('ai_advisor', 'purchase_start', 'annual');
select pg_temp.check(true, 'users can log their own paywall events');
select pg_temp.check(pg_temp.fails('select * from public.paywall_events') = '42501', 'users can''t read paywall events');
select pg_temp.check(
  pg_temp.fails('insert into public.paywall_events (user_id, trigger, action) values (''00000000-0000-0000-0000-0000000000f0'', ''general'', ''view'')') = '42501',
  'users can''t log events as someone else');
select pg_temp.check(
  pg_temp.fails('insert into public.paywall_events (trigger, action) values (''general'', ''hack'')') = '23514',
  'unknown paywall actions are refused');
reset role;

select pg_temp.check(
  (select count(*) = 2 and bool_and(user_id = '00000000-0000-0000-0000-0000000000e0') from public.paywall_events),
  'paywall events belong to the user who logged them');

-- Retried webhook deliveries are stored once.
set role service_role;
insert into public.purchase_events (id, user_id, type, event_at) values ('evt_1', '00000000-0000-0000-0000-0000000000f0', 'INITIAL_PURCHASE', now())
on conflict (id) do nothing;
insert into public.purchase_events (id, user_id, type, event_at) values ('evt_1', '00000000-0000-0000-0000-0000000000f0', 'INITIAL_PURCHASE', now())
on conflict (id) do nothing;
select pg_temp.check((select count(*) from public.purchase_events where id = 'evt_1') = 1, 'a repeated event is stored once');
reset role;

-- Deleting the account removes its history.
delete from auth.users where id = '00000000-0000-0000-0000-0000000000f0';
select pg_temp.check(
  not exists (select from public.purchase_events where user_id = '00000000-0000-0000-0000-0000000000f0')
  and not exists (select from public.feature_usage where user_id = '00000000-0000-0000-0000-0000000000f0'),
  'account deletion removes purchase history and usage');
