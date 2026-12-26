import { Stack } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Notice } from '../../components/settings/Notice';
import { SettingsGroup } from '../../components/settings/SettingsGroup';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { space } from '../../components/theme';
import { Button, Field, Screen } from '../../components/ui';
import { useT } from '../../i18n';
import { loadAccountDetails, type AccountDetails } from '../../settings/account';
import { useStore } from '../../state/store';

const MAX_NAME = 60;

/** Name (saved, and synced when signed in) and the account's email and sign-up date. */
export default function PersonalInformation() {
  const { t } = useT();
  const { preferences, setPreferences, account } = useStore();
  const [draft, setDraft] = useState(preferences.name ?? '');
  const [saved, setSaved] = useState(false);
  const [details, setDetails] = useState<AccountDetails | null>(null);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    loadAccountDetails()
      .then(setDetails)
      .catch((e) => setDetailsError(e instanceof Error ? e.message : String(e)));
  }, [account]);

  const trimmed = draft.trim();
  const changed = trimmed !== (preferences.name ?? '').trim();
  const tooLong = trimmed.length > MAX_NAME;

  const save = () => {
    if (tooLong) return;
    setPreferences({ name: trimmed });
    setDraft(trimmed);
    setSaved(true);
  };

  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: t('row.personal') }} />
      <View style={{ gap: space.sm }}>
        <Field
          label="Name"
          value={draft}
          onChangeText={(v) => {
            setDraft(v);
            setSaved(false);
          }}
          placeholder="What should we call you?"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          returnKeyType="done"
          onSubmitEditing={save}
          maxLength={MAX_NAME + 10}
          error={tooLong ? `Keep it under ${MAX_NAME} characters.` : undefined}
          hint={account ? 'Saved to your account, so it shows on all your devices.' : 'Saved on this device.'}
        />
        <Button title="Save" onPress={save} disabled={!changed || tooLong} />
      </View>
      {saved && !changed ? <Notice tone="success" title="Saved" body={account ? 'Your name will sync to your other devices.' : undefined} /> : null}

      {account ? (
        <SettingsGroup title="Account" inset={16}>
          <SettingsRow title="Email" value={account.email ?? details?.email ?? 'Hidden by your sign-in provider'} />
          {details?.createdAt ? <SettingsRow title="Member since" value={new Date(details.createdAt).toLocaleDateString()} /> : null}
        </SettingsGroup>
      ) : (
        <Notice title="Not signed in" body="Your name is kept on this device. Sign in to keep it in your account." />
      )}
      {detailsError ? <Notice tone="warning" title="Couldn’t load account details" body={detailsError} /> : null}
    </Screen>
  );
}
