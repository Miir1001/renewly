import { router, Stack, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Linking } from 'react-native';

import { SettingsGroup } from '../../components/settings/SettingsGroup';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { Card, Screen, Text } from '../../components/ui';
import { space } from '../../components/theme';
import { notificationPermission, type NotificationPermission } from '../../lib/notifications';
import { useT } from '../../i18n';
import { errorMessage, notify } from '../../settings/dialogs';
import { PRIVACY_URL } from '../../settings/links';
import { isSyncConfigured } from '../../sync/supabase';
import { useStore } from '../../state/store';

const PERMISSION_LABEL: Record<NotificationPermission, string> = {
  granted: 'Allowed',
  denied: 'Blocked',
  undetermined: 'Not asked yet',
  unsupported: 'Not available here',
};

/** What Renewly stores and where, and the phone permissions it uses. */
export default function PrivacySettings() {
  const { t } = useT();
  const { account } = useStore();
  const [notif, setNotif] = useState<NotificationPermission | null>(null);
  useFocusEffect(
    useCallback(() => {
      notificationPermission().then(setNotif).catch(() => setNotif('unsupported'));
    }, []),
  );

  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: t('row.privacy') }} />
      <Card style={{ gap: space.sm }}>
        <Text variant="headline">Your data</Text>
        <Text variant="subhead" muted>
          {account
            ? 'Your subscriptions are stored on this device and in your Renewly account. Row-level security means only you can read them.'
            : 'Your subscriptions are stored on this device only.'}{' '}
          Renewly never asks for bank logins or card numbers, and doesn’t sell or share your data.
        </Text>
        {account ? (
          <Text variant="subhead" muted>
            With your account, Renewly also keeps your Pro purchase events from the store, monthly counts of Pro feature use, and which upgrade screens you
            opened, to run Pro and improve it.
          </Text>
        ) : null}
      </Card>

      <SettingsGroup title="Permissions" footer="Renewly uses no location, contacts, camera or tracking.">
        <SettingsRow
          icon="notifications"
          tone="red"
          title="Notifications"
          value={notif ? PERMISSION_LABEL[notif] : undefined}
          onPress={() => router.push('/settings/notifications')}
        />
      </SettingsGroup>

      <SettingsGroup title="Control">
        <SettingsRow icon="download" tone="green" title={t('row.export')} onPress={() => router.push('/settings/data')} />
        {isSyncConfigured && !account ? (
          <SettingsRow icon="cloud-upload" tone="teal" title={t('row.signIn')} onPress={() => router.push('/account')} />
        ) : null}
        {PRIVACY_URL ? (
          <SettingsRow
            icon="lock-closed"
            tone="gray"
            title={t('row.privacyPolicy')}
            external
            onPress={() => Linking.openURL(PRIVACY_URL).catch((e) => notify(t('link.failed'), errorMessage(e)))}
          />
        ) : null}
      </SettingsGroup>
    </Screen>
  );
}
