import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Alert, Linking, Platform, Pressable, View } from 'react-native';

import { serviceColor } from '../../components/SubscriptionRow';
import { space, useTheme } from '../../components/theme';
import { Badge, Button, Card, Divider, Monogram, Row, Screen, SectionHeader, Text } from '../../components/ui';
import { getCategory } from '../../data/categories';
import { annualEquivalent, describeCycle, monthlyEquivalent, occurrencesBetween } from '../../lib/billing';
import { addDays, daysBetween, formatDate } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { REMINDER_OPTIONS } from '../../lib/reminders';
import { openPaywall } from '../../lib/nav';
import { useStore, useSubscription } from '../../state/store';

function confirm(title: string, message: string, ok: string, onOk: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onOk();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: ok, style: 'destructive', onPress: onOk },
  ]);
}

export default function SubscriptionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sub = useSubscription(id);
  const { c } = useTheme();
  const { today, setStatus, remove, markCancellationRequested, canAddMore } = useStore();

  if (!sub) {
    return (
      <Screen safeTop={false}>
        <Text muted>This subscription no longer exists.</Text>
      </Screen>
    );
  }

  const days = daysBetween(today, sub.nextDate);
  const upcoming = sub.status === 'active' ? occurrencesBetween(sub.nextDate, sub.cycle, sub.anchorDay, today, addDays(today, 365), 4) : [];
  const category = getCategory(sub.category);
  const cancelLink = sub.cancelUrl ?? sub.url;
  const payments = [...sub.payments].reverse().slice(0, 12);

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <Pressable onPress={() => router.push({ pathname: '/subscription/edit', params: { id: sub.id } })} hitSlop={10} accessibilityRole="button">
              <Text variant="headline" color={c.accent}>
                Edit
              </Text>
            </Pressable>
          ),
        }}
      />
      <Screen safeTop={false} contentStyle={{ paddingTop: space.sm }}>
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <Monogram name={sub.name} color={serviceColor(sub)} size={72} />
          <Text variant="title" style={{ textAlign: 'center' }}>
            {sub.name}
          </Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Badge label={category.name} tone="neutral" />
            {sub.isTrial && sub.status === 'active' ? <Badge label="Free trial" tone="warning" /> : null}
            {sub.status !== 'active' ? <Badge label={sub.status === 'paused' ? 'Paused' : 'Cancelled'} tone={sub.status === 'paused' ? 'warning' : 'neutral'} /> : null}
          </View>
        </View>

        <Card style={{ alignItems: 'center', gap: 4 }}>
          <Text variant="amountXL">{formatMoney(sub.amountMinor, sub.currency)}</Text>
          <Text variant="subhead" muted>
            {describeCycle(sub.cycle)}
          </Text>
          {sub.status === 'active' ? (
            <Text variant="callout" color={sub.isTrial ? c.warning : c.accent} style={{ marginTop: space.sm, fontWeight: '600' }}>
              {sub.isTrial ? 'Trial ends' : 'Renews'} {formatDate(sub.nextDate, { weekday: 'short', day: 'numeric', month: 'long' })}
              {days >= 0 ? ` · ${days === 0 ? 'today' : `in ${days} day${days === 1 ? '' : 's'}`}` : ''}
            </Text>
          ) : null}
        </Card>

        <Card padded={false}>
          <Row title="Per month" right={<Text variant="amount">{formatMoney(monthlyEquivalent(sub.amountMinor, sub.cycle), sub.currency)}</Text>} />
          <Divider />
          <Row title="Per year" right={<Text variant="amount">{formatMoney(annualEquivalent(sub.amountMinor, sub.cycle), sub.currency)}</Text>} />
          {sub.paymentMethod ? (
            <>
              <Divider />
              <Row title="Payment method" right={<Text muted>{sub.paymentMethod}</Text>} />
            </>
          ) : null}
          <Divider />
          <Row
            title="Reminders"
            right={
              <Text muted numberOfLines={1} style={{ maxWidth: 200 }}>
                {sub.reminderOffsets.length
                  ? sub.reminderOffsets.map((d) => REMINDER_OPTIONS.find((o) => o.days === d)?.label ?? `${d}d before`).join(', ')
                  : 'Off'}
              </Text>
            }
          />
          {sub.url ? (
            <>
              <Divider />
              <Row title="Website" right={<Ionicons name="open-outline" size={18} color={c.accent} />} onPress={() => Linking.openURL(sub.url!)} />
            </>
          ) : null}
        </Card>

        {sub.notes ? (
          <Card>
            <Text variant="footnote" muted>
              Notes
            </Text>
            <Text variant="callout">{sub.notes}</Text>
          </Card>
        ) : null}

        {upcoming.length ? (
          <>
            <SectionHeader title="Upcoming charges" />
            <Card padded={false}>
              {upcoming.map((d, i) => (
                <React.Fragment key={d}>
                  {i ? <Divider /> : null}
                  <Row title={formatDate(d, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })} right={<Text variant="amount">{formatMoney(sub.amountMinor, sub.currency)}</Text>} />
                </React.Fragment>
              ))}
            </Card>
          </>
        ) : null}

        {sub.priceHistory.length > 1 ? (
          <>
            <SectionHeader title="Price history" />
            <Card padded={false}>
              {[...sub.priceHistory].reverse().map((p, i) => (
                <React.Fragment key={`${p.changedAt}-${i}`}>
                  {i ? <Divider /> : null}
                  <Row title={formatDate(p.changedAt, { day: 'numeric', month: 'short', year: 'numeric' })} right={<Text variant="amount">{formatMoney(p.amountMinor, p.currency)}</Text>} />
                </React.Fragment>
              ))}
            </Card>
          </>
        ) : null}

        {payments.length ? (
          <>
            <SectionHeader title="Payment history" />
            <Card padded={false}>
              {payments.map((p, i) => (
                <React.Fragment key={p.date}>
                  {i ? <Divider /> : null}
                  <Row
                    title={formatDate(p.date, { day: 'numeric', month: 'short', year: 'numeric' })}
                    subtitle={p.status === 'expected' ? 'Expected charge' : 'Confirmed'}
                    right={<Text variant="amount">{formatMoney(p.amountMinor, p.currency)}</Text>}
                  />
                </React.Fragment>
              ))}
            </Card>
          </>
        ) : null}

        {sub.status !== 'cancelled' ? (
          <>
            <SectionHeader title="Cancel this subscription" />
            <Card style={{ gap: space.md }}>
              <Text variant="subhead" muted>
                Renewly can’t cancel on your behalf. Cancel with {sub.name} directly, then mark it as cancelled here to stop reminders.
              </Text>
              {cancelLink ? (
                <Button
                  title={sub.cancelUrl ? 'Open cancellation page' : 'Open website'}
                  icon="open-outline"
                  kind="secondary"
                  onPress={() => {
                    markCancellationRequested(sub.id);
                    Linking.openURL(cancelLink);
                  }}
                />
              ) : null}
              {sub.cancellation?.requestedAt ? (
                <Text variant="footnote" muted>
                  You opened the cancellation page on {formatDate(sub.cancellation.requestedAt)}. Did it go through?
                </Text>
              ) : null}
              <Button
                title="Mark as cancelled"
                kind="danger"
                onPress={() =>
                  confirm('Mark as cancelled?', 'Reminders stop and it no longer counts toward your totals. It stays in your history.', 'Mark cancelled', () =>
                    setStatus(sub.id, 'cancelled'),
                  )
                }
              />
            </Card>
          </>
        ) : null}

        <View style={{ gap: space.sm }}>
          {sub.status === 'active' ? (
            <Button title="Pause" icon="pause" kind="plain" onPress={() => setStatus(sub.id, 'paused')} />
          ) : (
            <Button
              title="Reactivate"
              icon="play"
              kind="secondary"
              // A cancelled subscription counts towards the free plan again once reactivated.
              onPress={() => (sub.status === 'cancelled' && !canAddMore ? openPaywall('unlimited_subscriptions') : setStatus(sub.id, 'active'))}
            />
          )}
          <Button
            title="Delete"
            icon="trash-outline"
            kind="plain"
            onPress={() =>
              confirm('Delete subscription?', 'This also removes its history. To keep a record, mark it as cancelled instead.', 'Delete', () => {
                router.back();
                remove(sub.id);
              })
            }
          />
        </View>
      </Screen>
    </View>
  );
}
