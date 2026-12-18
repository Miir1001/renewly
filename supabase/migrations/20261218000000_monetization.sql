-- Renewly Pro: purchase history, trial state, usage allowances and paywall analytics.
--
-- The entitlement is `pro_access` in RevenueCat. `public.entitlements` still
-- mirrors it (one row per user, written only by the Edge Functions); this
-- adds the trial and renewal details the reports and trial emails need.
--
-- Expensive features (AI Advisor, receipt scanning, reports) are metered here,
-- not in the app: the Edge Function that does the work calls consume_feature()
-- with the user's token before it starts, and the database refuses once the
-- month's allowance is used. Free users have no allowance.

-- ---------------------------------------------------------------------------
-- entitlements: trial and renewal details
-- ---------------------------------------------------------------------------

alter table public.entitlements
  -- RevenueCat's period type: 'normal', 'trial' or 'intro'.
  add column period_type text check (period_type in ('normal', 'trial', 'intro')),
  -- False once the user has turned off auto-renew (Pro stays until expires_at).
  add column will_renew boolean not null default false,
  add column billing_issue_at timestamptz;

-- One word for the state of the user's Pro access, as in the spec:
-- none, trial, active, grace (billing problem, still on), cancelled (won't renew,
-- still on) or expired.
create or replace function public.entitlement_status(e public.entitlements)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when e is null or not e.pro then 'none'
    when e.expires_at is not null and e.expires_at <= now() then
      case when e.grace_until > now() then 'grace' else 'expired' end
    when e.billing_issue_at is not null then 'grace'
    when e.period_type = 'trial' then 'trial'
    when not e.will_renew and e.expires_at is not null then 'cancelled'
    else 'active'
  end;
$$;

grant execute on function public.entitlement_status(public.entitlements) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- purchase_events: RevenueCat webhook history
-- ---------------------------------------------------------------------------

create table public.purchase_events (
  -- RevenueCat's event id. A retried delivery has the same id, so it is stored once.
  id text primary key check (char_length(id) <= 100),
  user_id uuid references auth.users (id) on delete cascade,
  -- INITIAL_PURCHASE, RENEWAL, CANCELLATION, UNCANCELLATION, EXPIRATION,
  -- BILLING_ISSUE, PRODUCT_CHANGE, TRANSFER, TEST, ...
  type text not null check (char_length(type) <= 40),
  product_id text check (char_length(product_id) <= 200),
  period_type text check (char_length(period_type) <= 20),
  store text check (char_length(store) <= 40),
  environment text check (environment in ('PRODUCTION', 'SANDBOX')),
  price numeric(12, 4),
  currency text check (char_length(currency) <= 3),
  event_at timestamptz not null,
  received_at timestamptz not null default now()
);

create index purchase_events_user on public.purchase_events (user_id, event_at desc);

alter table public.purchase_events enable row level security;
-- No policies: only the service role reads and writes it.
revoke all on public.purchase_events from anon, authenticated;
grant select, insert, update, delete on public.purchase_events to service_role;

-- ---------------------------------------------------------------------------
-- feature_usage: monthly allowances
-- ---------------------------------------------------------------------------

create table public.feature_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  feature text not null check (feature in ('ai_advisor', 'receipt_scanner', 'financial_reports')),
  -- First day of the calendar month (UTC) the count belongs to.
  period_start date not null,
  used int not null default 0 check (used >= 0),
  primary key (user_id, feature, period_start)
);

alter table public.feature_usage enable row level security;

create policy "feature_usage: owner can read" on public.feature_usage
  for select to authenticated using (user_id = (select auth.uid()));
-- No write policies: only consume_feature() changes counts.

revoke all on public.feature_usage from anon, authenticated;
grant select on public.feature_usage to authenticated;
grant select, insert, update, delete on public.feature_usage to service_role;

-- The monthly allowance of a metered feature. Keep in step with
-- PRO_LIMITS / FREE_LIMITS in src/pro/features.ts.
create or replace function public.feature_allowance(feature text, pro boolean)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when not pro then 0 else
    case feature
      when 'ai_advisor' then 30
      when 'receipt_scanner' then 10
      when 'financial_reports' then 4
      else 0
    end
  end;
$$;

grant execute on function public.feature_allowance(text, boolean) to authenticated, service_role;

-- Counts `amount` uses of `feature_name` for the signed-in user and returns how many
-- are left this month. Refuses, changing nothing, when:
--   RNW02  the feature needs Pro and the user doesn't have it;
--   RNW03  the month's allowance would be exceeded.
create or replace function public.consume_feature(feature_name text, amount int default 1)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  period date := date_trunc('month', now() at time zone 'utc')::date;
  allowance int;
  now_used int;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if amount is null or amount < 1 or amount > 100 then
    raise exception 'amount must be between 1 and 100' using errcode = '22023';
  end if;
  if feature_name is null or feature_name not in ('ai_advisor', 'receipt_scanner', 'financial_reports') then
    raise exception 'unknown feature %', feature_name using errcode = '22023';
  end if;

  allowance := public.feature_allowance(feature_name, public.has_pro(uid));
  if allowance = 0 then
    raise exception 'pro_required: % needs Renewly Pro', feature_name
      using errcode = 'RNW02', hint = 'Upgrade to Renewly Pro to use this.';
  end if;

  -- One statement, so two requests at once can't both squeeze in under the limit.
  insert into public.feature_usage as u (user_id, feature, period_start, used)
  select uid, feature_name, period, amount
  where amount <= allowance
  on conflict (user_id, feature, period_start) do update
    set used = u.used + excluded.used
    where u.used + excluded.used <= allowance
  returning u.used into now_used;

  if now_used is null then
    raise exception 'usage_limit: % allows % uses a month', feature_name, allowance
      using errcode = 'RNW03', hint = 'Your allowance resets on the 1st of next month.';
  end if;
  return allowance - now_used;
end;
$$;

revoke all on function public.consume_feature(text, int) from public, anon;
grant execute on function public.consume_feature(text, int) to authenticated;

-- What the signed-in user has used this month, for the usage screen.
create or replace function public.feature_usage_summary()
returns table (feature text, used int, allowance int, resets_on date)
language sql
stable
security definer
set search_path = ''
as $$
  select f.feature,
         coalesce(u.used, 0),
         public.feature_allowance(f.feature, public.has_pro(auth.uid())),
         (date_trunc('month', now() at time zone 'utc') + interval '1 month')::date
  from unnest(array['ai_advisor', 'receipt_scanner', 'financial_reports']) as f (feature)
  left join public.feature_usage u
    on u.user_id = auth.uid()
   and u.feature = f.feature
   and u.period_start = date_trunc('month', now() at time zone 'utc')::date
  where auth.uid() is not null;
$$;

revoke all on function public.feature_usage_summary() from public, anon;
grant execute on function public.feature_usage_summary() to authenticated;

-- ---------------------------------------------------------------------------
-- paywall_events: conversion funnel
-- ---------------------------------------------------------------------------

create table public.paywall_events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- What opened the paywall: a feature from src/pro/features.ts, or 'general'.
  trigger text not null check (trigger ~ '^[a-z_]{1,40}$'),
  action text not null check (action in ('view', 'purchase_start', 'purchase_success', 'purchase_cancel', 'purchase_error', 'restore_success', 'close')),
  plan text check (plan in ('annual', 'monthly')),
  -- Paywall copy experiment arm, when one is running.
  variant text check (char_length(variant) <= 40),
  created_at timestamptz not null default now()
);

create index paywall_events_created on public.paywall_events (created_at);

alter table public.paywall_events enable row level security;

create policy "paywall_events: owner can add" on public.paywall_events
  for insert to authenticated with check (user_id = (select auth.uid()));
-- No select policy: the app writes events, only the service role reads them.

revoke all on public.paywall_events from anon, authenticated;
grant insert (trigger, action, plan, variant) on public.paywall_events to authenticated;
grant select, insert, update, delete on public.paywall_events to service_role;
