// RevenueCat → Supabase: keeps public.entitlements in step with purchases,
// renewals, cancellations, refunds and expirations.
// Deploy without JWT checks (RevenueCat has no Supabase token); requests are
// checked against REVENUECAT_WEBHOOK_SECRET instead:
//   supabase functions deploy revenuecat-webhook --no-verify-jwt
import { deps } from '../_shared/deps.ts';
import { handleWebhook } from '../_shared/handlers.ts';

Deno.serve((req) => handleWebhook(req, { ...deps, secret: Deno.env.get('REVENUECAT_WEBHOOK_SECRET') }));
