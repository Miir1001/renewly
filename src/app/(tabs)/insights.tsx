import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { AiQuota } from '../../components/ai/AiQuota';
import { ForecastByCategory } from '../../components/insights/ForecastByCategory';
import { WhatIfSimulator } from '../../components/insights/WhatIfSimulator';
import { ConversionNote } from '../../components/ConversionNote';
import { ProTeaser } from '../../components/ProTeaser';
import { serviceColor } from '../../components/SubscriptionRow';
import { radius, space, useTheme } from '../../components/theme';
import { Card, EmptyState, LargeTitle, Monogram, Row, Screen, Segmented, SectionHeader, Text, type IconName } from '../../components/ui';
import { buildInsights, byCategory, forecast, type Forecast, mostExpensive, paymentsInRange, primaryTotals } from '../../lib/analytics';
import { annualEquivalent, monthlyEquivalent } from '../../lib/billing';
import { addMonths, endOfMonth, formatDate, startOfMonth } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { useReporting } from '../../fx/FxProvider';
import type { Reported } from '../../lib/fx';
import { useFeatureAccess } from '../../pro/ProProvider';
import { useStore } from '../../state/store';

type Period = 'monthly' | 'annual';

export default function Insights() {
  const { c } = useTheme();
  const { subscriptions, preferences, today } = useStore();
  const canUse = useFeatureAccess();
  const [period, setPeriod] = useState<Period>('monthly');
  const currency = preferences.currency;
  // Everything below is computed on amounts converted into the reporting currency where a rate is known.
  const { subs: reported, converted, rates } = useReporting();
  const { primary, others } = primaryTotals(reported, currency);
  const cats = byCategory(reported, currency);
  const top = mostExpensive(reported, currency, 5);
  const allInsights = buildInsights(reported, currency, today);
  // Price changes are Pro (price monitoring); the other suggestions stay free.
  const insights = canUse('price_monitoring') ? allInsights : allInsights.filter((i) => i.kind !== 'price');
  const hiddenPriceChanges = allInsights.length - insights.length;
  const ahead = [3, 6, 12].map((n) => forecast(reported, currency, today, n));
  const scale = period === 'monthly' ? 1 : 12;

  // Six-month projection of what will actually be charged in each calendar month.
  const months = Array.from({ length: 6 }, (_, i) => {
    const m = addMonths(startOfMonth(today), i);
    const total = paymentsInRange(reported, i === 0 ? today : m, endOfMonth(m))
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
            + {formatMoney(period === 'monthly' ? o.monthly : o.annual, o.currency)} in {o.currency} ({o.count}), no exchange rate yet
          </Text>
        ))}
        <ConversionNote converted={converted} currency={currency} rates={rates} />
      </Card>

      <SectionHeader title="AI features" />
      <AiQuota />

      <SectionHeader title="Forecast" />
      {canUse('spending_forecast') ? (
        <>
          <Card style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row' }}>
              {ahead.map((f) => (
                <View key={f.months} style={{ flex: 1, gap: 2 }}>
                  <Text variant="footnote" muted>
                    Next {f.months} months
                  </Text>
                  <Text variant="amount" numberOfLines={1} adjustsFontSizeToFit>
                    {formatMoney(f.total, currency)}
                  </Text>
                </View>
              ))}
            </View>
            <Text variant="footnote" muted>
              {forecastNote(ahead[2], currency)}
            </Text>
          </Card>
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
          <ForecastByCategory subscriptions={reported} currency={currency} today={today} />
        </>
      ) : (
        <ProTeaser
          feature="spending_forecast"
          icon="trending-up-outline"
          title="Spending forecast"
          body="What you’ll pay over the next 3, 6 and 12 months, annual renewals included."
        />
      )}

      {canUse('advanced_analytics') ? (
        <>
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
                        {(sub as Reported).originalCurrency ? '≈ ' : ''}
                        {formatMoney(period === 'monthly' ? monthlyEquivalent(sub.amountMinor, sub.cycle) : annualEquivalent(sub.amountMinor, sub.cycle), sub.currency)}
                      </Text>
                    }
                  />
                ))}
              </Card>
            </>
          ) : null}

        </>
      ) : (
        <>
          <SectionHeader title="Where your money goes" />
          <ProTeaser
            feature="advanced_analytics"
            icon="pie-chart-outline"
            title="Advanced analytics"
            body="Spending by category and your most expensive subscriptions."
          />
        </>
      )}

      <SectionHeader title="What-if simulator" />
      <WhatIfSimulator subscriptions={reported} currency={currency} />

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
      {hiddenPriceChanges ? (
        <ProTeaser
          feature="price_monitoring"
          icon="pricetag-outline"
          title={hiddenPriceChanges === 1 ? '1 price change found' : `${hiddenPriceChanges} price changes found`}
          body="See what went up and what it costs you over a year."
        />
      ) : null}
      <Text variant="footnote" muted style={{ textAlign: 'center' }}>
        Suggestions are based only on what you’ve entered. Renewly can’t see whether you use a service.
      </Text>
    </Screen>
  );
}

function forecastNote(year: Forecast, currency: string) {
  const renewals = year.annualRenewals
    ? `, including ${year.annualRenewals} yearly renewal${year.annualRenewals === 1 ? '' : 's'} in the next 12 months`
    : '';
  const others = year.others.length ? ` Plus ${year.others.map((o) => formatMoney(o.total, o.currency)).join(', ')} over 12 months.` : '';
  return `Every scheduled charge in ${currency} from today${renewals}.${others}`;
}
