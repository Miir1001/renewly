// Called by the app (signed in) right after a purchase or restore, so the
// server knows about Pro before RevenueCat's webhook arrives.
import { deps, userIdFromRequest } from '../_shared/deps.ts';
import { handleRefresh } from '../_shared/handlers.ts';

Deno.serve((req) => handleRefresh(req, { ...deps, userIdFrom: userIdFromRequest }));
