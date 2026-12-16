import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { radius, space, useTheme } from '../components/theme';
import { Badge, Button, Card, Text, type IconName } from '../components/ui';
import { FREE_SUBSCRIPTION_LIMIT } from '../lib/types';
import { useStore } from '../state/store';

const FEATURES: [IconName, string, boolean][] = [
  ['infinite-outline', 'Unlimited subscriptions', true],
  ['analytics-outline', 'Advanced spending analytics', true],
  ['hourglass-outline', 'Free trial protection', true],
  ['trending-up-outline', 'Price history', true],
  ['document-text-outline', 'Receipt scanning', false],
  ['sparkles-outline', 'AI-powered insights', false],
  ['people-outline', 'Family sharing', false],
  ['cloud-upload-outline', 'Cloud backup & sync', false],
];

/**
 * Paywall. Purchases are not wired yet: RevenueCat (with server-side receipt
 * validation) replaces the preview toggle before release.
 */
export default function Pro() {
  const { c } = useTheme();
  const { preferences, setPreferences, subscriptions } = useStore();
  const [plan, setPlan] = useState<'annual' | 'monthly'>('annual');
  const atLimit = !preferences.pro && subscriptions.filter((s) => s.status !== 'cancelled').length >= FREE_SUBSCRIPTION_LIMIT;

  return (
    <ScrollView style={{ backgroundColor: c.surface }} contentContainerStyle={{ padding: space.xl, gap: space.lg }}>
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <View style={{ width: 64, height: 64, borderRadius: 18, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="star" size={32} color="#fff" />
        </View>
        <Text variant="title" style={{ textAlign: 'center' }}>
          {preferences.pro ? 'You have Renewly Pro' : 'Renewly Pro'}
        </Text>
        <Text variant="callout" muted style={{ textAlign: 'center' }}>
          {atLimit
            ? `The free plan covers ${FREE_SUBSCRIPTION_LIMIT} subscriptions. Upgrade to track all of them.`
            : 'Everything you need to stay ahead of every recurring payment.'}
        </Text>
      </View>

      <Card style={{ gap: space.md }}>
        {FEATURES.map(([icon, label, available]) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Ionicons name={icon} size={20} color={c.accent} />
            <Text variant="callout" style={{ flex: 1 }}>
              {label}
            </Text>
            {!available ? <Badge label="Soon" tone="neutral" /> : null}
          </View>
        ))}
      </Card>

      {!preferences.pro ? (
        <>
          <View style={{ gap: space.sm }}>
            <PlanOption selected={plan === 'annual'} onPress={() => setPlan('annual')} title="Yearly" price="$19.99 / year" note="≈ $1.67 / month" badge="Best value" />
            <PlanOption selected={plan === 'monthly'} onPress={() => setPlan('monthly')} title="Monthly" price="$2.99 / month" />
          </View>
          <Card style={{ backgroundColor: c.warningSoft, borderColor: 'transparent' }}>
            <Text variant="footnote">
              Purchases aren’t connected in this build. “Preview Pro” unlocks Pro features on this device for testing only.
            </Text>
          </Card>
          <Button
            title="Preview Pro"
            onPress={() => {
              setPreferences({ pro: true });
              router.back();
            }}
          />
        </>
      ) : (
        <Button title="Turn off Pro preview" kind="plain" onPress={() => setPreferences({ pro: false })} />
      )}
      <Button title="Not now" kind="plain" onPress={() => router.back()} />
    </ScrollView>
  );
}

function PlanOption({ selected, onPress, title, price, note, badge }: { selected: boolean; onPress: () => void; title: string; price: string; note?: string; badge?: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.lg,
        backgroundColor: c.card,
        borderWidth: 2,
        borderColor: selected ? c.accent : c.border,
      }}
    >
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? c.accent : c.textSecondary} />
      <View style={{ flex: 1 }}>
        <Text variant="headline">{title}</Text>
        {note ? (
          <Text variant="footnote" muted>
            {note}
          </Text>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        {badge ? <Badge label={badge} tone="success" /> : null}
        <Text variant="amount">{price}</Text>
      </View>
    </Pressable>
  );
}
