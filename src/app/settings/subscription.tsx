import { router, Stack } from 'expo-router';
import React, { useState } from 'react';

import { Notice } from '../../components/settings/Notice';
import { SettingsGroup } from '../../components/settings/SettingsGroup';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { Screen } from '../../components/ui';
import { openPaywall } from '../../lib/nav';
import { useT } from '../../i18n';
import { describeStatus } from '../../pro/plans';
import { usePro } from '../../pro/ProProvider';
import { errorMessage, notify } from '../../settings/dialogs';

const STORE_NAME: Record<string, string> = {
  APP_STORE: 'App Store',
  MAC_APP_STORE: 'Mac App Store',
  PLAY_STORE: 'Google Play',
  STRIPE: 'Web',
  PROMOTIONAL: 'Promotional',
  TEST_STORE: 'Test Store',
};

/** Renewly Pro as RevenueCat reports it for the `pro_access` entitlement. */
export default function SubscriptionSettings() {
  const { t } = useT();
  const pro = usePro();
  const { status } = pro;
  const [opening, setOpening] = useState(false);

  const manage = async () => {
    setOpening(true);
    try {
      await pro.manage();
    } catch (e) {
      notify(t('link.failed'), errorMessage(e));
    } finally {
      setOpening(false);
    }
  };

  const state = !status.active
    ? 'Free'
    : status.billingIssue
      ? 'Payment problem'
      : status.trial
        ? 'Free trial'
        : status.willRenew
          ? 'Active'
          : 'Cancelled, active until expiry';

  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: t('row.pro') }} />
      {!pro.available ? (
        <Notice title={t('pro.notAvailable')} body="Purchases need the iPhone or Android app with RevenueCat configured." />
      ) : status.billingIssue ? (
        <Notice
          tone="warning"
          title="The store couldn’t renew Pro"
          body="Update your payment method in your store account to keep Pro."
          action={{ title: t('pro.manage'), onPress: manage }}
        />
      ) : null}
      {status.sandbox ? <Notice title="Sandbox purchase" body="This is a test purchase: no real money was charged." /> : null}

      <SettingsGroup inset={16} footer={status.active ? describeStatus(status) : undefined}>
        <SettingsRow title="Plan" value={status.active ? 'Renewly Pro' : 'Free'} />
        <SettingsRow title="Status" value={state} />
        {status.active && status.expiresAt ? (
          <SettingsRow
            title={status.willRenew ? 'Renews' : 'Expires'}
            value={new Date(status.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
          />
        ) : null}
        {status.store ? <SettingsRow title="Billed through" value={STORE_NAME[status.store] ?? status.store} /> : null}
      </SettingsGroup>

      {pro.available ? (
        <SettingsGroup>
          {status.active ? (
            <SettingsRow icon="card" tone="blue" title={t('pro.manage')} external loading={opening} onPress={manage} />
          ) : (
            <SettingsRow icon="star" tone="purple" title={t('pro.upgrade')} onPress={() => openPaywall('general')} />
          )}
          <SettingsRow icon="receipt" tone="gray" title={t('row.history')} onPress={() => router.push('/settings/history')} />
        </SettingsGroup>
      ) : null}
    </Screen>
  );
}
