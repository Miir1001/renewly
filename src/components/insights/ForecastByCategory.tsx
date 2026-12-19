import React from 'react';
import { View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { forecastByCategory } from '../../lib/planning';
import type { Subscription } from '../../lib/types';
import { radius, space, useTheme } from '../theme';
import { Card, Text } from '../ui';

/** Every scheduled charge in the next 12 months, split by category with each one's share. */
export function ForecastByCategory({ subscriptions, currency, today }: { subscriptions: Subscription[]; currency: string; today: string }) {
  const { c } = useTheme();
  const { total, rows } = forecastByCategory(subscriptions, currency, today, 12);
  if (!rows.length) return null;
  return (
    <Card style={{ gap: space.md }}>
      <View style={{ gap: 2 }}>
        <Text variant="footnote" muted>
          12-month forecast
        </Text>
        <Text variant="amountXL">{formatMoney(total, currency)}</Text>
      </View>
      {rows.map((r) => {
        const pct = Math.round(r.share * 100);
        return (
          <View key={r.category.id} style={{ gap: 6 }} accessible accessibilityLabel={`${r.category.name}: ${formatMoney(r.amount, currency)}, ${pct}%`}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
              <Text variant="subhead" style={{ flex: 1 }} numberOfLines={1}>
                {r.category.name}
              </Text>
              <Text variant="subhead" muted>
                {formatMoney(r.amount, currency)} · {pct}%
              </Text>
            </View>
            <View style={{ height: 8, borderRadius: radius.pill, backgroundColor: c.glassActive, overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(2, r.share * 100)}%`, height: '100%', borderRadius: radius.pill, backgroundColor: r.category.color }} />
            </View>
          </View>
        );
      })}
      <Text variant="footnote" muted>
        Scheduled charges in {currency} from today, yearly renewals included.
      </Text>
    </Card>
  );
}
