import { router, Stack } from 'expo-router';
import React, { useState } from 'react';

import { Notice } from '../../components/settings/Notice';
import { SettingsGroup } from '../../components/settings/SettingsGroup';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { Screen } from '../../components/ui';
import { formatSyncTime } from '../../lib/dates';
import { openPaywall } from '../../lib/nav';
import { FREE_SUBSCRIPTION_LIMIT } from '../../lib/types';
import { useT } from '../../i18n';
import { usePro } from '../../pro/ProProvider';
import { isSyncConfigured } from '../../sync/supabase';
import { useStore } from '../../state/store';

/** The real state of cloud sync: last sync, waiting changes, anything held back, and Sync now. */
export default function CloudSync() {
  const { t } = useT();
  const { account, syncStatus, pendingChanges, heldBack, syncNow, subscriptions } = useStore();
  const pro = usePro();
  const [syncing, setSyncing] = useState(false);

  const run = async () => {
    setSyncing(true);
    try {
      await syncNow();
    } finally {
      setSyncing(false);
    }
  };

  const busy = syncing || syncStatus.state === 'syncing';
  const last = syncStatus.state === 'idle' || syncStatus.state === 'error' ? syncStatus.lastSyncedAt : null;

  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: t('row.sync') }} />
      {!isSyncConfigured ? (
        <Notice title="Cloud sync isn’t set up in this build" body="Your subscriptions are kept on this device. Use Export My Data to keep a copy." />
      ) : !account ? (
        <Notice
          title="Not signed in"
          body="Sign in to back up your subscriptions and use them on all your devices."
          action={{ title: t('row.signIn'), onPress: () => router.push('/account') }}
        />
      ) : (
        <>
          {syncStatus.state === 'error' ? <Notice tone="error" title={t('sync.error')} body={syncStatus.message} /> : null}
          {heldBack ? (
            <Notice
              tone="warning"
              title={`${heldBack} ${heldBack === 1 ? 'subscription isn’t' : 'subscriptions aren’t'} backed up`}
              body={
                pro.status.active
                  ? 'Confirming your Pro purchase with your account. They’ll upload on the next sync.'
                  : `The free plan backs up ${FREE_SUBSCRIPTION_LIMIT} active subscriptions. The rest stay on this device until you upgrade.`
              }
              action={pro.status.active ? undefined : { title: t('pro.upgrade'), onPress: () => openPaywall('unlimited_subscriptions') }}
            />
          ) : null}
          <SettingsGroup inset={16} footer="Renewly syncs automatically a few seconds after each change and when the app opens.">
            <SettingsRow title="Account" value={account.email ?? t('profile.signedIn')} />
            <SettingsRow
              title="Status"
              value={busy ? t('sync.syncing') : syncStatus.state === 'error' ? t('sync.error') : last ? 'Up to date' : t('sync.waiting')}
            />
            <SettingsRow title="Last synced" value={last ? formatSyncTime(last) : 'Not yet'} />
            <SettingsRow title="Changes waiting" value={String(pendingChanges)} />
            <SettingsRow title="Subscriptions on this device" value={String(subscriptions.length)} />
          </SettingsGroup>
          <SettingsGroup>
            <SettingsRow icon="sync" tone="teal" title="Sync now" chevron={false} loading={busy} onPress={run} />
          </SettingsGroup>
        </>
      )}
      <SettingsGroup footer="A backup file you keep yourself, separate from cloud sync.">
        <SettingsRow icon="archive" tone="gray" title="Backup & export" onPress={() => router.push('/settings/data')} />
      </SettingsGroup>
    </Screen>
  );
}
