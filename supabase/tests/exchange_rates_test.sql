-- exchange_rates: readable by everyone, written only by the service role.
\set ON_ERROR_STOP on
\set QUIET on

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

grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

set role service_role;
insert into public.exchange_rates (currency, per_usd, rates_date) values ('USD', 1, '2027-01-15'), ('UZS', 12650.5, '2027-01-15');
reset role;

set role anon;
select pg_temp.check((select count(*) from public.exchange_rates) = 2, 'signed-out apps can read the rates');
select pg_temp.check(pg_temp.fails($$insert into public.exchange_rates (currency, per_usd, rates_date) values ('EUR', 0.9, '2027-01-15')$$) = '42501', 'anon cannot add rates');
reset role;

set role authenticated;
select pg_temp.check(pg_temp.fails($$update public.exchange_rates set per_usd = 1 where currency = 'UZS'$$) = '42501', 'users cannot change rates');
select pg_temp.check(pg_temp.fails($$delete from public.exchange_rates$$) = '42501', 'users cannot delete rates');
reset role;

set role service_role;
select pg_temp.check(pg_temp.fails($$insert into public.exchange_rates (currency, per_usd, rates_date) values ('eur', 0.9, '2027-01-15')$$) = '23514', 'codes must be ISO 4217');
select pg_temp.check(pg_temp.fails($$insert into public.exchange_rates (currency, per_usd, rates_date) values ('EUR', 0, '2027-01-15')$$) = '23514', 'rates must be positive');
reset role;
