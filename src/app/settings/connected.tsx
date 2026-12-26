import { router, Stack } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Platform } from 'react-native';

import { Notice } from '../../components/settings/Notice';
import { SettingsGroup } from '../../components/settings/SettingsGroup';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { Screen } from '../../components/ui';
import { useT } from '../../i18n';
import { usePro } from '../../pro/ProProvider';
import { loadAccountDetails, PROVIDER_LABEL, type AccountDetails, type Provider } from '../../settings/account';
import { isSyncConfigured } from '../../sync/supabase';
import { useLoad } from '../../settings/useLoad';
import { useStore } from '../../state/store';

const ICONS: Record<Provider, 'logo-apple' | 'logo-google' | 'mail'> = { apple: 'logo-apple', google: 'logo-google', email: 'mail' };

/** Sign-in providers linked to the account, and the store that bills Pro. */
export default function ConnectedAccounts() {
  const { t } = useT();
  const { account } = useStore();
  const pro = usePro();
  const loaded = useLoad(loadAccountDetails);
  const details: AccountDetails | null = loaded.state === 'ready' ? loaded.data : null;

  const store = Platform.OS === 'ios' ? 'App Store' : Platform.OS === 'android' ? 'Google Play' : null;

  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: t('row.connected') }} />
      {!isSyncConfigured ? (
        <Notice title="Accounts aren’t set up in this build" body="Sign-in needs a Supabase project configured for the app." />
      ) : !account ? (
        <Notice title="Not signed in" body="Sign in with Apple, Google or your email to connect an account." action={{ title: t('row.signIn'), onPress: () => router.push('/account') }} />
      ) : loaded.state === 'loading' ? (
        <ActivityIndicator style={{ marginTop: 24 }} />
      ) : loaded.state === 'error' ? (
        <Notice tone="error" title="Couldn’t load your account" body={loaded.message} action={{ title: 'Try again', onPress: loaded.reload }} />
      ) : (
        <SettingsGroup title="Sign-in" footer="These are the ways you can sign in to your Renewly account.">
          {(['apple', 'google', 'email'] as const).map((p) => (
            <SettingsRow
              key={p}
              icon={ICONS[p]}
              tone="gray"
              title={PROVIDER_LABEL[p]}
              value={details?.providers.includes(p) ? 'Connected' : 'Not connected'}
            />
          ))}
        </SettingsGroup>
      )}
      {store && pro.available ? (
        <SettingsGroup title="Purchases" footer="Renewly Pro is billed by your store account. Restore Purchases links it to this device.">
          <SettingsRow icon="bag" tone="blue" title={store} value={pro.status.active ? 'Renewly Pro active' : 'No active purchase'} />
        </SettingsGroup>
      ) : null}
    </Screen>
  );
}
