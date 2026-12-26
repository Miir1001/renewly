import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { mostExpensive } from '../../lib/analytics';
import { formatMoney } from '../../lib/money';
import type { Reported } from '../../lib/fx';
import { space, useTheme } from '../theme';
import { Card, Text } from '../ui';

/** "Highest: ChatGPT Plus $20.00/mo": the most expensive active plan, as a monthly equivalent. */
export function HighestInsight({ subscriptions, currency }: { subscriptions: Reported[]; currency: string }) {
  const { c } = useTheme();
  const [top] = mostExpensive(subscriptions, currency, 1);
  if (!top) return null;
  return (
    <Card
      onPress={() => router.push(`/subscription/${top.sub.id}`)}
      accessibilityRole="button"
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: c.accentSoft, borderColor: 'transparent' }}
    >
      <Ionicons name="sparkles" size={18} color={c.accent} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="caption" color={c.accent} style={{ fontWeight: '700', letterSpacing: 0.5 }}>
          SMART INSIGHT
        </Text>
        <Text variant="subhead">
          Highest: {top.sub.name} {(top.sub as Reported).originalCurrency ? '≈ ' : ''}
          {formatMoney(top.monthly, currency)}/mo
          {top.sub.cycle.unit === 'month' && top.sub.cycle.count === 1 ? '' : ' (monthly equivalent)'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textSecondary} />
    </Card>
  );
}
