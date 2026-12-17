-- Run after auth_stub.sql and the migrations. Any failed check raises an error.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), false);
end $$;

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok - %', what;
end $$;

grant execute on function pg_temp.as_user(text), pg_temp.check(boolean, text) to authenticated, anon;

set role authenticated;

-- User A creates a subscription and a profile.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.subscriptions (id, name, category, amount_minor, currency, cycle_unit, cycle_count, next_date, anchor_day, updated_at)
values ('11111111-1111-1111-1111-111111111111', 'Netflix', 'entertainment', 1549, 'USD', 'month', 1, '2027-01-31', 31, '2027-01-01T10:00:00Z');
insert into public.profiles (user_id, currency) values ('00000000-0000-0000-0000-00000000000a', 'EUR');
select pg_temp.check((select user_id from public.subscriptions where id = '11111111-1111-1111-1111-111111111111') = '00000000-0000-0000-0000-00000000000a', 'user_id defaults to the signed-in user');

-- User B cannot see or change A's rows.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.subscriptions) = 0, 'B cannot read A''s subscriptions');
select pg_temp.check((select count(*) from public.profiles) = 0, 'B cannot read A''s profile');
update public.subscriptions set name = 'hacked' where id = '11111111-1111-1111-1111-111111111111';
do $$ begin
  begin
    insert into public.subscriptions (id, user_id, name, category, amount_minor, currency, cycle_unit, cycle_count, next_date, anchor_day)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'other', 1, 'USD', 'month', 1, '2027-01-01', 1);
    raise exception 'FAILED: B inserted a row owned by A';
  exception when insufficient_privilege then raise notice 'ok - B cannot insert rows for A';
  end;
  begin
    insert into public.subscriptions (id, name, category, amount_minor, currency, cycle_unit, cycle_count, next_date, anchor_day)
    values ('11111111-1111-1111-1111-111111111111', 'steal', 'other', 1, 'USD', 'month', 1, '2027-01-01', 1)
    on conflict (id) do update set name = excluded.name;
    raise exception 'FAILED: B upserted over A''s row';
  exception when insufficient_privilege then raise notice 'ok - B cannot upsert over A''s row';
  end;
end $$;
do $$ begin
  begin
    delete from public.subscriptions;
    raise notice 'ok - delete is a no-op without a delete grant/policy';
  exception when insufficient_privilege then raise notice 'ok - hard deletes are not allowed';
  end;
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select name from public.subscriptions where id = '11111111-1111-1111-1111-111111111111') = 'Netflix', 'A''s row unchanged by B');

-- Last write wins on client updated_at.
update public.subscriptions set amount_minor = 999, updated_at = '2026-12-31T00:00:00Z' where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.check((select amount_minor from public.subscriptions where id = '11111111-1111-1111-1111-111111111111') = 1549, 'stale update is ignored');
update public.subscriptions set amount_minor = 1799, updated_at = '2027-02-01T00:00:00Z' where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.check((select amount_minor from public.subscriptions where id = '11111111-1111-1111-1111-111111111111') = 1799, 'newer update is applied');

-- The pull cursor moves only on accepted writes.
create temp table cursor_before as select server_updated_at from public.subscriptions where id = '11111111-1111-1111-1111-111111111111';
update public.subscriptions set name = 'old', updated_at = '2026-01-01T00:00:00Z' where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.check((select server_updated_at from public.subscriptions where id = '11111111-1111-1111-1111-111111111111') = (select server_updated_at from cursor_before), 'rejected write does not move the cursor');

-- Soft delete sticks.
update public.subscriptions set deleted_at = '2027-02-02T00:00:00Z', updated_at = '2027-02-02T00:00:00Z' where id = '11111111-1111-1111-1111-111111111111';
update public.subscriptions set deleted_at = null, updated_at = '2027-03-01T00:00:00Z' where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.check((select deleted_at is not null from public.subscriptions where id = '11111111-1111-1111-1111-111111111111'), 'deleted rows cannot be resurrected');

-- user_id cannot be changed.
do $$ begin
  begin
    update public.subscriptions set user_id = '00000000-0000-0000-0000-00000000000b', updated_at = '2028-01-01T00:00:00Z';
    raise exception 'FAILED: ownership changed';
  exception when insufficient_privilege then raise notice 'ok - ownership cannot be transferred';
  end;
end $$;

-- Validation.
do $$ begin
  begin
    insert into public.subscriptions (id, name, category, amount_minor, currency, cycle_unit, cycle_count, next_date, anchor_day)
    values (gen_random_uuid(), 'Bad', 'other', -1, 'USD', 'month', 1, '2027-01-01', 1);
    raise exception 'FAILED: negative amount accepted';
  exception when check_violation then raise notice 'ok - negative amounts rejected';
  end;
end $$;

-- Anonymous users see nothing.
reset role;
set role anon;
select pg_temp.as_user(null);
do $$ begin
  begin
    perform count(*) from public.subscriptions;
    raise exception 'FAILED: anon can read subscriptions';
  exception when insufficient_privilege then raise notice 'ok - anon has no access';
  end;
end $$;

-- Account deletion removes everything for that user only.
reset role;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.subscriptions (id, name, category, amount_minor, currency, cycle_unit, cycle_count, next_date, anchor_day)
values (gen_random_uuid(), 'Spotify', 'music', 1199, 'USD', 'month', 1, '2027-01-05', 5);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.delete_account();
reset role;
select pg_temp.check((select count(*) from auth.users where id = '00000000-0000-0000-0000-00000000000a') = 0, 'delete_account removes the user');
select pg_temp.check((select count(*) from public.subscriptions where user_id = '00000000-0000-0000-0000-00000000000a') = 0, 'and their subscriptions');
select pg_temp.check((select count(*) from public.profiles) = 0, 'and their profile');
select pg_temp.check((select count(*) from public.subscriptions where user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'other users are untouched');
