import React, { useState } from 'react';
import { Switch, View } from 'react-native';

import { monthlyEquivalent, shortCycle } from '../../lib/billing';
import { formatMoney } from '../../lib/money';
import { whatIf } from '../../lib/planning';
import type { Reported } from '../../lib/fx';
import { serviceColor } from '../SubscriptionRow';
import { space, useTheme } from '../theme';
import { Card, Divider, Monogram, Text } from '../ui';

/** Switch subscriptions off to see what cancelling them would save. Changes nothing until the user acts elsewhere. */
export function WhatIfSimulator({ subscriptions, currency }: { subscriptions: Reported[]; currency: string }) {
  const { c } = useTheme();
  const [cancelled, setCancelled] = useState<ReadonlySet<string>>(new Set());
  const active = subscriptions
    .filter((s) => s.status === 'active')
    .sort((a, b) => monthlyEquivalent(b.amountMinor, b.cycle) - monthlyEquivalent(a.amountMinor, a.cycle));
  if (!active.length) return null;
  const r = whatIf(subscriptions, currency, cancelled);
  const toggle = (id: string, keep: boolean) =>
    setCancelled((prev) => {
      const next = new Set(prev);
      if (keep) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Card padded={false}>
      <View style={{ padding: 16, gap: 2 }}>
        <Text variant="footnote" muted>
          Switch off what you’d cancel
        </Text>
        <Text variant="amountXL" color={r.monthly ? c.success : c.text}>
          Save {formatMoney(r.monthly, currency)}/mo
        </Text>
        <Text variant="footnote" muted>
          {formatMoney(r.annual, currency)} a year · you’d pay {formatMoney(r.after, currency)}/mo
          {r.others.length ? ` · plus ${r.others.map((o) => `${formatMoney(o.monthly, o.currency)}/mo`).join(', ')}` : ''}
        </Text>
      </View>
      {active.map((s) => {
        const keep = !cancelled.has(s.id);
        return (
          <React.Fragment key={s.id}>
            <Divider inset={space.lg} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm, opacity: keep ? 1 : 0.55 }}>
              <Monogram name={s.name} color={serviceColor(s)} size={32} />
              <View style={{ flex: 1 }}>
                <Text variant="callout" numberOfLines={1} style={{ textDecorationLine: keep ? 'none' : 'line-through' }}>
                  {s.name}
                </Text>
                <Text variant="footnote" muted>
                  {formatMoney(s.originalAmountMinor ?? s.amountMinor, s.originalCurrency ?? s.currency)}
                  {shortCycle(s.cycle)}
                </Text>
              </View>
              <Switch
                value={keep}
                onValueChange={(v) => toggle(s.id, v)}
                trackColor={{ true: c.accent }}
                accessibilityLabel={`Keep ${s.name}`}
              />
            </View>
          </React.Fragment>
        );
      })}
      <Divider inset={space.lg} />
      <Text variant="footnote" muted style={{ padding: space.lg }}>
        A simulation only: nothing is cancelled. Yearly and weekly plans count as their monthly equivalent.
      </Text>
    </Card>
  );
}
