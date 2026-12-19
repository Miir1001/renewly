import React, { useMemo, useState } from 'react';
import { Platform, Share, View } from 'react-native';

import { MonthGrid } from '../../components/MonthGrid';
import { serviceColor, SubscriptionRow } from '../../components/SubscriptionRow';
import { space, useTheme } from '../../components/theme';
import { Button, Card, Divider, LargeTitle, Screen, Segmented, SectionHeader, Text } from '../../components/ui';
import { useRates } from '../../fx/FxProvider';
import { paymentsInRange, upcomingPayments } from '../../lib/analytics';
import { addDays, daysBetween, endOfMonth, formatDate, startOfMonth } from '../../lib/dates';
import { toReportingAmounts } from '../../lib/fx';
import { buildICS } from '../../lib/ics';
import { formatMoney, sumByCurrency } from '../../lib/money';
import { useStore } from '../../state/store';

type Mode = 'month' | 'list';

export default function CalendarScreen() {
  const { c } = useTheme();
  const { subscriptions, today, preferences } = useStore();
  const [mode, setMode] = useState<Mode>('month');
  const [month, setMonth] = useState(today);
  const [selected, setSelected] = useState(today);

  const monthPayments = useMemo(
    () => paymentsInRange(subscriptions, startOfMonth(month), endOfMonth(month)),
    [subscriptions, month],
  );

  const markers = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const p of monthPayments) (m[p.date] ??= []).push(p.sub.isTrial ? c.warning : serviceColor(p.sub));
    return m;
  }, [monthPayments, c.warning]);

  const dayPayments = monthPayments.filter((p) => p.date === selected);
  const { rates } = useRates();
  const monthSum = toReportingAmounts(
    monthPayments.map((p) => ({ amountMinor: p.amountMinor, currency: p.sub.currency })),
    preferences.currency,
    rates,
  );
  const monthTotals = [...sumByCurrency(monthSum.items)];

  const exportCalendar = async () => {
    const ics = buildICS(subscriptions);
    if (Platform.OS === 'web') {
      const blob = new Blob([ics], { type: 'text/calendar' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'renewly.ics';
      a.click();
      return;
    }
    await Share.share({ title: 'Renewly renewals', message: ics });
  };

  return (
    <Screen>
      <LargeTitle title="Calendar" />
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'month', label: 'Month' },
          { value: 'list', label: 'Next 8 weeks' },
        ]}
      />

      {mode === 'month' ? (
        <>
          <Card>
            <MonthGrid month={month} onMonthChange={setMonth} selected={selected} onSelect={setSelected} today={today} markers={markers} />
          </Card>
          <Card style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text variant="subhead" muted>
              {formatDate(month, { month: 'long' })} total
            </Text>
            <Text variant="amount">
              {monthSum.approx ? '≈ ' : ''}
              {monthTotals.length
                ? monthTotals.map(([cur, v]) => formatMoney(v, cur)).join(' + ')
                : formatMoney(0, preferences.currency)}
            </Text>
          </Card>
          <SectionHeader title={formatDate(selected, { weekday: 'long', day: 'numeric', month: 'long' })} />
          <Card padded={false}>
            {dayPayments.length ? (
              dayPayments.map((p, i) => (
                <React.Fragment key={`${p.sub.id}-${p.date}`}>
                  {i ? <Divider inset={72} /> : null}
                  <SubscriptionRow sub={p.sub} today={today} date={p.date} amountMinor={p.amountMinor} showCycle={false} />
                </React.Fragment>
              ))
            ) : (
              <View style={{ padding: space.lg }}>
                <Text variant="subhead" muted>
                  No payments on this day.
                </Text>
              </View>
            )}
          </Card>
        </>
      ) : (
        <WeekList />
      )}

      <Button title="Export to calendar (.ics)" icon="share-outline" kind="secondary" onPress={exportCalendar} disabled={!subscriptions.length} />
    </Screen>
  );
}

function WeekList() {
  const { subscriptions, today, preferences } = useStore();
  const { rates } = useRates();
  const items = upcomingPayments(subscriptions, today, 56);
  const weeks = new Map<number, typeof items>();
  for (const it of items) {
    const w = Math.floor(daysBetween(today, it.date) / 7);
    weeks.set(w, [...(weeks.get(w) ?? []), it]);
  }
  if (!items.length) {
    return (
      <Card>
        <Text variant="subhead" muted>
          No renewals in the next 8 weeks.
        </Text>
      </Card>
    );
  }
  return (
    <>
      {[...weeks.entries()].map(([w, list]) => {
        const sum = toReportingAmounts(
          list.map((l) => ({ amountMinor: l.amountMinor, currency: l.sub.currency })),
          preferences.currency,
          rates,
        );
        const totals = [...sumByCurrency(sum.items)];
        return (
          <View key={w} style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="headline">
                {w === 0 ? 'This week' : w === 1 ? 'Next week' : `Week of ${formatDate(addDays(today, w * 7))}`}
              </Text>
              <Text variant="subhead" muted>
                {sum.approx ? '≈ ' : ''}
                {totals.map(([cur, v]) => formatMoney(v, cur)).join(' + ')}
              </Text>
            </View>
            <Card padded={false}>
              {list.map((it, i) => (
                <React.Fragment key={`${it.sub.id}-${it.date}`}>
                  {i ? <Divider inset={72} /> : null}
                  <SubscriptionRow sub={it.sub} today={today} date={it.date} showCycle={false} />
                </React.Fragment>
              ))}
            </Card>
          </View>
        );
      })}
      <Text variant="footnote" muted style={{ textAlign: 'center' }}>
        Showing renewals until {formatDate(addDays(today, 56), { day: 'numeric', month: 'long' })}
      </Text>
    </>
  );
}
