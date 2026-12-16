import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { getService } from '../data/catalog';
import { getCategory } from '../data/categories';
import { shortCycle } from '../lib/billing';
import { daysBetween, type ISODate, relativeDays } from '../lib/dates';
import { formatMoney } from '../lib/money';
import type { Subscription } from '../lib/types';
import { Badge, Monogram, Row, Text } from './ui';

export function serviceColor(s: Subscription) {
  return getService(s.serviceId)?.color ?? getCategory(s.category).color;
}

export function SubscriptionRow({
  sub,
  today,
  date,
  amountMinor,
  showCycle = true,
}: {
  sub: Subscription;
  today: ISODate;
  /** Override the date shown (e.g. a specific calendar occurrence). */
  date?: ISODate;
  amountMinor?: number;
  showCycle?: boolean;
}) {
  const when = date ?? sub.nextDate;
  const days = daysBetween(today, when);
  let subtitle: string;
  if (sub.status === 'paused') subtitle = 'Paused';
  else if (sub.status === 'cancelled') subtitle = 'Cancelled';
  else {
    const rel = relativeDays(when, today);
    const phrase = /^(Today|Tomorrow|Yesterday|In )/.test(rel) ? rel[0].toLowerCase() + rel.slice(1) : `on ${rel}`;
    subtitle = `${sub.isTrial ? 'Trial ends' : 'Renews'} ${phrase}`;
  }

  return (
    <Row
      onPress={() => router.push(`/subscription/${sub.id}`)}
      left={<Monogram name={sub.name} color={serviceColor(sub)} />}
      title={sub.name}
      subtitle={subtitle}
      right={
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Text variant="amount" style={{ opacity: sub.status === 'active' ? 1 : 0.5 }}>
            {formatMoney(amountMinor ?? sub.amountMinor, sub.currency)}
            {showCycle ? (
              <Text variant="footnote" muted>
                {shortCycle(sub.cycle)}
              </Text>
            ) : null}
          </Text>
          {sub.status === 'active' && sub.isTrial ? (
            <Badge label="Trial" tone="warning" />
          ) : sub.status === 'active' && days >= 0 && days <= 3 ? (
            <Badge label={days === 0 ? 'Today' : `${days}d`} tone="info" />
          ) : null}
        </View>
      }
    />
  );
}

