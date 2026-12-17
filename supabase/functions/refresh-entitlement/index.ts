// Called by the app (signed in) right after a purchase or restore, so the
// server knows about Pro before RevenueCat's webhook arrives.
import { admin, deps } from '../_shared/deps.ts';
import { handleRefresh } from '../_shared/handlers.ts';

Deno.serve((req) =>
  handleRefresh(req, {
    ...deps,
    async userIdFrom(r) {
      const token = r.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
      if (!token) return null;
      const { data, error } = await admin.auth.getUser(token);
      return error ? null : (data.user?.id ?? null);
    },
  }),
);
