import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback } from 'react';
import { View } from 'react-native';

import { type FeatureUsage, loadUsage } from '../../ai/client';
import { formatDate } from '../../lib/dates';
import { openPaywall } from '../../lib/nav';
import { PRO_LIMITS } from '../../pro/features';
import { usePro } from '../../pro/ProProvider';
import { useLoad } from '../../settings/useLoad';
import { radius, space, useTheme } from '../theme';
import { Card, Text } from '../ui';

const CARDS = [
  { feature: 'ai_advisor', title: 'AI Advisor', unit: 'questions', allowance: PRO_LIMITS.aiRequestsPerMonth },
  { feature: 'receipt_scanner', title: 'Receipt OCR', unit: 'scans', allowance: PRO_LIMITS.receiptScansPerMonth },
] as const;

/** This month's AI allowance: locked on the free plan, uses left (from the server) on Pro. */
export function AiQuota() {
  const pro = usePro().status.active;
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>{pro ? <ProQuota /> : CARDS.map((c) => <Locked key={c.feature} {...c} />)}</View>
  );
}

function Locked({ feature, title }: (typeof CARDS)[number]) {
  const { c } = useTheme();
  return (
    <Card style={{ flex: 1, gap: 4 }} onPress={() => openPaywall(feature)} accessibilityRole="button" accessibilityLabel={`${title} quota locked. Unlock Pro.`}>
      <Text variant="footnote" muted>
        {title} quota
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="lock-closed" size={16} color={c.text} />
        <Text variant="headline">Locked</Text>
      </View>
      <Text variant="footnote" color={c.accent} style={{ fontWeight: '600' }}>
        Unlock Pro →
      </Text>
    </Card>
  );
}

function ProQuota() {
  const usage = useLoad(loadUsage);
  const { reload } = usage;
  // Uses change on the Advisor and Scan screens; re-read when Insights is shown again.
  useFocusEffect(useCallback(() => reload(), [reload]));
  const rows: FeatureUsage[] | null = usage.state === 'ready' ? usage.data : null;
  return (
    <>
      {CARDS.map((card) => {
        const row = rows?.find((r) => r.feature === card.feature);
        return <Meter key={card.feature} title={card.title} unit={card.unit} row={row} loading={usage.state === 'loading'} />;
      })}
    </>
  );
}

function Meter({ title, unit, row, loading }: { title: string; unit: string; row?: FeatureUsage; loading: boolean }) {
  const { c } = useTheme();
  const left = row ? Math.max(0, row.allowance - row.used) : null;
  const share = row && row.allowance ? left! / row.allowance : 0;
  return (
    <Card style={{ flex: 1, gap: 6 }}>
      <Text variant="footnote" muted>
        {title} quota
      </Text>
      {row ? (
        <>
          <Text variant="headline">
            {left} of {row.allowance} left
          </Text>
          <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: c.glassActive, overflow: 'hidden' }}>
            <View style={{ width: `${share * 100}%`, height: '100%', backgroundColor: left ? c.accent : c.warning }} />
          </View>
          <Text variant="caption" muted>
            {unit} · resets {formatDate(row.resetsOn)}
          </Text>
        </>
      ) : (
        <Text variant="subhead" muted>
          {loading ? 'Loading…' : 'Sign in to see your uses'}
        </Text>
      )}
    </Card>
  );
}
