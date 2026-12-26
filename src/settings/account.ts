/**
 * Account details for Settings, read from Supabase Auth: how the user signs
 * in, and their name and picture from Apple or Google when they shared them.
 */
import type { User, UserIdentity } from '@supabase/supabase-js';

import { supabase } from '../sync/supabase';

export type Provider = 'apple' | 'google' | 'email';

export const PROVIDER_LABEL: Record<Provider, string> = { apple: 'Apple', google: 'Google', email: 'Email' };

export interface AccountDetails {
  email: string | null;
  providers: Provider[];
  avatarUrl: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
}

/** Sign-in methods linked to the account, in a stable order. */
export function providersOf(identities: Pick<UserIdentity, 'provider'>[] | undefined, user?: Pick<User, 'app_metadata'>): Provider[] {
  const raw = new Set<string>([
    ...(identities ?? []).map((i) => i.provider),
    ...((user?.app_metadata?.providers as string[] | undefined) ?? []),
  ]);
  return (['apple', 'google', 'email'] as const).filter((p) => raw.has(p));
}

/** An https picture URL from the provider's profile, if any. */
export function avatarOf(user: Pick<User, 'user_metadata'>): string | null {
  const m = user.user_metadata ?? {};
  const url = (m.avatar_url ?? m.picture) as unknown;
  return typeof url === 'string' && url.startsWith('https://') ? url : null;
}

export async function loadAccountDetails(): Promise<AccountDetails | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  const user = data.user;
  if (!user) return null;
  return {
    email: user.email ?? null,
    providers: providersOf(user.identities, user),
    avatarUrl: avatarOf(user),
    createdAt: user.created_at ?? null,
    lastSignInAt: user.last_sign_in_at ?? null,
  };
}

/** Signs out every other device; this one stays signed in. */
export async function signOutOtherDevices(): Promise<void> {
  if (!supabase) throw new Error('Cloud sync isn’t set up in this build.');
  const { error } = await supabase.auth.signOut({ scope: 'others' });
  if (error) throw error;
}
