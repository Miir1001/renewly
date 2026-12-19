-- AI Advisor and receipt scanning (Edge Functions ai-advisor and scan-receipt).
--
-- The functions count a use with consume_feature() before calling the AI model,
-- so the allowance can't be overspent. When the model then fails (network,
-- outage, a refused request), the use is given back here, so the user doesn't
-- pay for an answer they never got. Only the service role (the functions) may
-- call it.

create or replace function public.refund_feature(p_user uuid, feature_name text, amount int default 1)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.feature_usage
     set used = greatest(used - greatest(amount, 0), 0)
   where user_id = p_user
     and feature = feature_name
     and period_start = date_trunc('month', now() at time zone 'utc')::date;
$$;

revoke all on function public.refund_feature(uuid, text, int) from public, anon, authenticated;
grant execute on function public.refund_feature(uuid, text, int) to service_role;
