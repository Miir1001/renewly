// AI Advisor (Renewly Pro): answers a question about the user's subscriptions.
// Counts one use of the monthly allowance; a failed answer gives it back.
import { handleAdvice } from '../_shared/ai.ts';
import { aiDeps } from '../_shared/claude.ts';

Deno.serve((req) => handleAdvice(req, aiDeps));
