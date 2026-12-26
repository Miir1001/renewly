import { Stack } from 'expo-router';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Notice } from '../../components/settings/Notice';
import { SettingsGroup } from '../../components/settings/SettingsGroup';
import { space, useTheme } from '../../components/theme';
import { Badge, EmptyState, Screen, Text } from '../../components/ui';
import { useT } from '../../i18n';
import type { PurchaseEntry } from '../../pro/plans';
import { usePro } from '../../pro/ProProvider';
import { useLoad } from '../../settings/useLoad';

const STATUS: Record<PurchaseEntry['status'], { label: string; tone: 'success' | 'warning' | 'error' | 'neutral' | 'info' }> = {
  active: { label: 'Active', tone: 'success' },
  trial: { label: 'Trial', tone: 'info' },
  cancelled: { label: 'Won’t renew', tone: 'warning' },
  billing_issue: { label: 'Payment problem', tone: 'warning' },
  refunded: { label: 'Refunded', tone: 'error' },
  expired: { label: 'Expired', tone: 'neutral' },
};

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Renewly Pro purchases from RevenueCat, newest first. */
export default function PurchaseHistory() {
  const { t } = useT();
  const { c } = useTheme();
  const pro = usePro();
  const loaded = useLoad(pro.history);
  const entries = loaded.state === 'ready' ? loaded.data : null;

  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: t('row.history') }} />
      {!pro.available ? (
        <Notice title={t('pro.notAvailable')} />
      ) : loaded.state === 'error' ? (
        <Notice tone="error" title="Couldn’t load purchases" body={loaded.message} action={{ title: 'Try again', onPress: loaded.reload }} />
      ) : !entries ? (
        <ActivityIndicator style={{ marginTop: 24 }} />
      ) : !entries.length ? (
        <EmptyState icon="receipt-outline" title="No purchases yet" body="Renewly Pro purchases made with this store account show up here." />
      ) : (
        <SettingsGroup
          inset={16}
          footer="Apple and Google email a receipt for every charge. Refunds are handled by the store you paid through."
        >
          {entries.map((e) => (
            <View key={e.productId} style={{ padding: space.lg, gap: 4 }} accessible accessibilityLabel={`Renewly Pro ${e.title}, ${STATUS[e.status].label}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Text variant="headline" style={{ flex: 1 }}>
                  Renewly Pro · {e.title}
                </Text>
                <Badge label={STATUS[e.status].label} tone={STATUS[e.status].tone} />
              </View>
              <Text variant="subhead" muted>
                Started {day(e.startedAt)} · Current period from {day(e.periodStartedAt)}
              </Text>
              {e.expiresAt ? (
                <Text variant="subhead" muted>
                  {e.status === 'active' || e.status === 'trial' ? 'Renews' : 'Ends'} {day(e.expiresAt)}
                </Text>
              ) : null}
              {e.sandbox ? (
                <Text variant="footnote" color={c.warning}>
                  Test purchase
                </Text>
              ) : null}
            </View>
          ))}
        </SettingsGroup>
      )}
    </Screen>
  );
}
