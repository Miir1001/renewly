import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { Notice } from '../../components/settings/Notice';
import { SettingsGroup } from '../../components/settings/SettingsGroup';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { Screen } from '../../components/ui';
import { useT } from '../../i18n';
import { loadAccountDetails, PROVIDER_LABEL, signOutOtherDevices, type AccountDetails } from '../../settings/account';
import { confirmAction, errorMessage } from '../../settings/dialogs';
import { useLoad } from '../../settings/useLoad';
import { useStore } from '../../state/store';

/** How the user signs in, and signing out of every other device. */
export default function Security() {
  const { t } = useT();
  const { account } = useStore();
  const loaded = useLoad(loadAccountDetails);
  const details: AccountDetails | null = loaded.state === 'ready' ? loaded.data : null;
  const [signingOut, setSigningOut] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);


  const others = async () => {
    const ok = await confirmAction(
      'Sign out other devices?',
      'Every other phone or tablet signed in to your account is signed out. This one stays signed in.',
      'Sign out others',
      t('common.cancel'),
    );
    if (!ok) return;
    setSigningOut(true);
    setResult(null);
    try {
      await signOutOtherDevices();
      setResult({ ok: true, message: 'Other devices are signed out. They’ll need to sign in again to sync.' });
    } catch (e) {
      setResult({ ok: false, message: errorMessage(e) });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: t('row.security') }} />
      {!account ? (
        <Notice title="Not signed in" body="Sign in to see how your account is protected." />
      ) : loaded.state === 'loading' ? (
        <ActivityIndicator style={{ marginTop: 24 }} />
      ) : loaded.state === 'error' ? (
        <Notice tone="error" title="Couldn’t load your account" body={loaded.message} action={{ title: 'Try again', onPress: loaded.reload }} />
      ) : (
        <>
          <SettingsGroup
            title="Sign-in methods"
            footer="Renewly has no password of its own: you sign in with Apple, Google or a one-time code sent to your email, so your account is as safe as those accounts."
          >
            {(details?.providers.length ? details.providers : []).map((p) => (
              <SettingsRow key={p} icon={p === 'apple' ? 'logo-apple' : p === 'google' ? 'logo-google' : 'mail'} tone="gray" title={PROVIDER_LABEL[p]} value="Connected" />
            ))}
            {!details?.providers.length ? <SettingsRow icon="key" tone="gray" title="No sign-in method found" /> : null}
          </SettingsGroup>
          {details?.lastSignInAt ? (
            <SettingsGroup inset={16}>
              <SettingsRow title="Last sign-in" value={new Date(details.lastSignInAt).toLocaleString()} />
            </SettingsGroup>
          ) : null}
          <SettingsGroup footer="Use this if you lost a phone or signed in on someone else’s device.">
            <SettingsRow icon="phone-portrait" tone="red" title="Sign out other devices" chevron={false} loading={signingOut} onPress={others} />
          </SettingsGroup>
          {result ? <Notice tone={result.ok ? 'success' : 'error'} title={result.ok ? 'Done' : 'Couldn’t sign out other devices'} body={result.message} /> : null}
        </>
      )}
    </Screen>
  );
}
