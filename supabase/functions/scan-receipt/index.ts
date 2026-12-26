// Receipt scanning (Renewly Pro): reads a subscription receipt image into
// fields the app can pre-fill. Counts one use; a failed read gives it back.
import { handleReceipt } from '../_shared/ai.ts';
import { aiDeps } from '../_shared/claude.ts';

Deno.serve((req) => handleReceipt(req, aiDeps));
