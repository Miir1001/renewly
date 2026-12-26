import { router } from 'expo-router';
import React from 'react';

import { openPaywall } from '../../lib/nav';
import { usePro } from '../../pro/ProProvider';
import { useStore } from '../../state/store';
import { isSyncConfigured } from '../../sync/supabase';
import { Notice } from '../settings/Notice';

type Feature = 'ai_advisor' | 'receipt_scanner';

/**
 * What stops the user from using an AI feature right now, as a notice with
 * the way forward, or null when they can use it. The server checks the same
 * things again; this only saves a pointless request.
 */
export function useAiGate(feature: Feature, name: string): React.ReactElement | null {
  const pro = usePro().status.active;
  const { account } = useStore();
  if (!pro) {
    return (
      <Notice
        icon="lock-closed"
        title={`${name} is part of Renewly Pro`}
        body={feature === 'ai_advisor' ? 'Pro includes 30 questions a month.' : 'Pro includes 10 receipt scans a month.'}
        action={{ title: 'Unlock Pro', onPress: () => openPaywall(feature) }}
      />
    );
  }
  if (!isSyncConfigured) {
    return <Notice tone="warning" title="Not available in this build" body="AI features run on the Renewly server, which isn’t set up here." />;
  }
  if (!account) {
    return (
      <Notice
        title="Sign in to continue"
        body="AI features run on Renewly’s server, so they need your account. Your Pro plan comes with you."
        action={{ title: 'Sign in', onPress: () => router.push('/account') }}
      />
    );
  }
  return null;
}
