import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { serviceColor } from '../../components/SubscriptionRow';
import { radius, space, useTheme } from '../../components/theme';
import { Card, EmptyState, LargeTitle, Monogram, Row, Screen, Segmented, SectionHeader, Text, type IconName } from '../../components/ui';
import { buildInsights, byCategory, mostExpensive, paymentsInRange, primaryTotals } from '../../lib/analytics';
import { annualEquivalent, monthlyEquivalent } from '../../lib/billing';
import { addMonths, endOfMonth, formatDate, startOfMonth } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { useStore } from '../../state/store';

type Period = 'monthly' | 'annual';

export default function Insights() {
  const { c } = useTheme();
  const { subscriptions, preferences, today } = useStore();
  const [period, setPeriod] = useState<Period>('monthly');
  const currency = preferences.currency;
  const { primary, others } = primaryTotals(subscriptions, currency);
  const cats = byCategory(subscriptions, currency);
  const top = mostExpensive(subscriptions, currency, 5);
  const insights = buildInsights(subscriptions, currency, today);
  const scale = period === 'monthly' ? 1 : 12;

  // Six-month projection of what will actually be charged in each calendar month.
  const months = Array.from({ length: 6 }, (_, i) => {
    const m = addMonths(startOfMonth(today), i);
    const total = paymentsInRange(subscriptions, i === 0 ? today : m, endOfMonth(m))
      .filter((p) => p.sub.currency === currency)
      .reduce((s, p) => s + p.amountMinor, 0);
    return { month: m, total };
  });
  const maxMonth = Math.max(1, ...months.map((m) => m.total));

  if (!subscriptions.some((s) => s.status === 'active')) {
    return (
      <Screen>
        <LargeTitle title="Insights" />
        <EmptyState icon="pie-chart-outline" title="No data yet" body="Once you add active subscriptions you'll see spending by category, projections and suggestions here." />
      </Screen>
    );
  }

  const icon: Record<string, IconName> = {
    trial: 'hourglass-outline',
    annual: 'calendar-outline',
    overlap: 'copy-outline',
    price: 'trending-up-outline',
    paused: 'pause-circle-outline',
    expensive: 'cash-outline',
  };
  const toneColor = { info: c.accent, warning: c.warning, success: c.success };

  return (
    <Screen>
      <LargeTitle title="Insights" />
      <Segmented
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'monthly', label: 'Monthly' },
          { value: 'annual', label: 'Yearly' },
        ]}
      />

      <Card style={{ gap: 4 }}>
        <Text variant="footnote" muted>
          {period === 'monthly' ? 'Average per month' : 'Projected per year'}
        </Text>
        <Text variant="amountXL">{formatMoney(period === 'monthly' ? primary.monthly : primary.annual, currency)}</Text>
        <Text variant="footnote" muted>
          Across {primary.count} active subscription{primary.count === 1 ? '' : 's'} in {currency}. Weekly, quarterly and yearly plans are
          converted to an equivalent {period === 'monthly' ? 'monthly' : 'yearly'} cost.
        </Text>
        {others.map((o) => (
          <Text key={o.currency} variant="footnote" muted>
            + {formatMoney(period === 'monthly' ? o.monthly : o.annual, o.currency)} in {o.currency} ({o.count})
          </Text>
        ))}
      </Card>

      <SectionHeader title="Charges by month" />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, height: 140 }}>
          {months.map((m) => (
            <View key={m.month} style={{ flex: 1, alignItems: 'center', gap: 6 }} accessible accessibilityLabel={`${formatDate(m.month, { month: 'long' })}: ${formatMoney(m.total, currency)}`}>
              <Text variant="caption" muted numberOfLines={1} adjustsFontSizeToFit>
                {m.total ? formatMoney(m.total, currency, { compact: true }) : ''}
              </Text>
              <View
                style={{
                  width: '70%',
                  height: Math.max(4, (m.total / maxMonth) * 90),
                  borderRadius: 6,
                  backgroundColor: m.month === startOfMonth(today) ? c.accent : c.accentSoft,
                }}
              />
              <Text variant="caption" muted>
                {formatDate(m.month, { month: 'short' })}
              </Text>
            </View>
          ))}
        </View>
        <Text variant="footnote" muted style={{ marginTop: space.md }}>
          Scheduled renewals in {currency}; this month counts from today.
        </Text>
      </Card>

      {cats.length ? (
        <>
          <SectionHeader title="By category" />
          <Card style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2 }}>
              {cats.map((cat) => (
                <View key={cat.category.id} style={{ flex: cat.monthly || 0.0001, backgroundColor: cat.category.color }} />
              ))}
            </View>
            {cats.map((cat) => {
              const pct = primary.monthly ? Math.round((cat.monthly / primary.monthly) * 100) : 0;
              return (
                <View key={cat.category.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                  <View style={{ width: 30, height: 30, borderRadius: radius.sm, backgroundColor: cat.category.color, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={cat.category.icon as IconName} size={16} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="callout">{cat.category.name}</Text>
                    <Text variant="footnote" muted>
                      {cat.count} · {pct}%
                    </Text>
                  </View>
                  <Text variant="amount">{formatMoney(cat.monthly * scale, currency)}</Text>
                </View>
              );
            })}
          </Card>
        </>
      ) : null}

      {top.length ? (
        <>
          <SectionHeader title="Most expensive" />
          <Card padded={false}>
            {top.map(({ sub }) => (
              <Row
                key={sub.id}
                onPress={() => router.push(`/subscription/${sub.id}`)}
                left={<Monogram name={sub.name} color={serviceColor(sub)} size={36} />}
                title={sub.name}
                right={
                  <Text variant="amount">
                    {formatMoney(period === 'monthly' ? monthlyEquivalent(sub.amountMinor, sub.cycle) : annualEquivalent(sub.amountMinor, sub.cycle), sub.currency)}
                  </Text>
                }
              />
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="Suggestions" />
      {insights.length ? (
        insights.map((i) => (
          <Card key={i.id} style={{ flexDirection: 'row', gap: space.md }}>
            <Ionicons name={icon[i.kind]} size={22} color={toneColor[i.tone]} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="headline">{i.title}</Text>
              <Text variant="subhead" muted>
                {i.body}
              </Text>
            </View>
          </Card>
        ))
      ) : (
        <Card>
          <Text variant="subhead" muted>
            Nothing needs your attention right now.
          </Text>
        </Card>
      )}
      <Text variant="footnote" muted style={{ textAlign: 'center' }}>
        Suggestions are based only on what you’ve entered. Renewly can’t see whether you use a service.
      </Text>
    </Screen>
  );
}
