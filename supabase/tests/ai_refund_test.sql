-- refund_feature: gives an AI use back when the model call fails.
-- Run after auth_stub.sql and the migrations.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'refund@example.com');

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok - %', what;
end $$;

create or replace function pg_temp.fails(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate;
end $$;

grant execute on all functions in schema pg_temp to authenticated, service_role;

insert into public.feature_usage (user_id, feature, period_start, used) values
  ('00000000-0000-0000-0000-0000000000a1', 'ai_advisor', date_trunc('month', now() at time zone 'utc')::date, 2),
  ('00000000-0000-0000-0000-0000000000a1', 'ai_advisor', (date_trunc('month', now() at time zone 'utc') - interval '1 month')::date, 5);

set role authenticated;
select pg_temp.check(pg_temp.fails($$select public.refund_feature('00000000-0000-0000-0000-0000000000a1', 'ai_advisor', 1)$$) = '42501',
  'signed-in users cannot refund themselves');
reset role;

set role service_role;
select public.refund_feature('00000000-0000-0000-0000-0000000000a1', 'ai_advisor', 1);
reset role;
select pg_temp.check((select used from public.feature_usage where user_id = '00000000-0000-0000-0000-0000000000a1'
  and feature = 'ai_advisor' and period_start = date_trunc('month', now() at time zone 'utc')::date) = 1,
  'the service role gives one use back this month');
select pg_temp.check((select used from public.feature_usage where user_id = '00000000-0000-0000-0000-0000000000a1'
  and feature = 'ai_advisor' and period_start < date_trunc('month', now() at time zone 'utc')::date) = 5,
  'earlier months are untouched');

set role service_role;
select public.refund_feature('00000000-0000-0000-0000-0000000000a1', 'ai_advisor', 10);
reset role;
select pg_temp.check((select used from public.feature_usage where user_id = '00000000-0000-0000-0000-0000000000a1'
  and feature = 'ai_advisor' and period_start = date_trunc('month', now() at time zone 'utc')::date) = 0,
  'usage never goes below zero');
