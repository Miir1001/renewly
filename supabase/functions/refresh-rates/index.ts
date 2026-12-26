// Stores today's exchange rates for the app's currency conversion. Run once a
// day by a scheduled job with the CRON_SECRET (see README); deploy with
// --no-verify-jwt, since the caller is the job, not a signed-in user.
import { admin } from '../_shared/deps.ts';
import { handleRefreshRates, RATES_URL } from '../_shared/rates.ts';

Deno.serve((req) =>
  handleRefreshRates(req, {
    secret: Deno.env.get('CRON_SECRET'),
    async fetchRates() {
      const res = await fetch(RATES_URL);
      if (!res.ok) throw new Error(`rates service answered ${res.status}`);
      return await res.json();
    },
    async saveRates(rows) {
      const { error } = await admin.from('exchange_rates').upsert(rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), { onConflict: 'currency' });
      if (error) throw error;
    },
  }),
);
