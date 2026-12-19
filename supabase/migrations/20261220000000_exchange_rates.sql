-- Daily exchange rates, so the app can convert totals into the user's main
-- currency. Filled by the refresh-rates Edge Function (service role); anyone,
-- signed in or not, may read them: they're public market data.

create table public.exchange_rates (
  currency text primary key check (currency ~ '^[A-Z]{3}$'),
  -- Units of this currency per 1 USD.
  per_usd numeric not null check (per_usd > 0),
  -- The day the rates service published these rates.
  rates_date date not null,
  updated_at timestamptz not null default now()
);

alter table public.exchange_rates enable row level security;

create policy "exchange rates are public" on public.exchange_rates for select to anon, authenticated using (true);

revoke all on public.exchange_rates from anon, authenticated;
grant select on public.exchange_rates to anon, authenticated;
grant all on public.exchange_rates to service_role;
