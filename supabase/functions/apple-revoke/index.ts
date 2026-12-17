// Called by the iOS app (signed in) just before it deletes an account that
// uses Sign in with Apple: Apple requires apps to revoke the user's tokens.
// Secrets: APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 file),
// APPLE_CLIENT_ID (the bundle id, app.renewly).
import { handleAppleRevoke, revokeAppleAuthorization } from '../_shared/apple.ts';
import { env, userIdFromRequest } from '../_shared/deps.ts';

Deno.serve((req) =>
  handleAppleRevoke(req, {
    userIdFrom: userIdFromRequest,
    revoke: (code) =>
      revokeAppleAuthorization(
        code,
        { teamId: env('APPLE_TEAM_ID'), keyId: env('APPLE_KEY_ID'), privateKey: env('APPLE_PRIVATE_KEY'), clientId: env('APPLE_CLIENT_ID') },
        fetch,
        new Date(),
      ),
  }),
);
