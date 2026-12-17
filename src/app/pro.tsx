import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, View } from 'react-native';

import { radius, space, useTheme } from '../components/theme';
import { Badge, Button, Card, Text, type IconName } from '../components/ui';
import { FREE_SUBSCRIPTION_LIMIT } from '../lib/types';
import { describeStatus, type PlanOption } from '../pro/plans';
import { usePro } from '../pro/ProProvider';
import { useStore } from '../state/store';

const FEATURES: [IconName, string, boolean][] = [
  ['infinite-outline', 'Unlimited subscriptions', true],
  ['analytics-outline', 'Advanced spending analytics', true],
  ['hourglass-outline', 'Free trial protection', true],
  ['trending-up-outline', 'Price history', true],
  ['document-text-outline', 'Receipt scanning', false],
  ['sparkles-outline', 'AI-powered insights', false],
  ['people-outline', 'Family sharing', false],
];

const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;
const STORE_ACCOUNT = Platform.select({ ios: 'Apple Account', android: 'Google Play account', default: 'store account' });

function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

/** The paywall, and the Pro status screen for subscribers. */
export default function Pro() {
  const { c } = useTheme();
  const { setPreferences, subscriptions } = useStore();
  const pro = usePro();
  const { status, available, plans, plansState, loadPlans } = pro;
  const [selected, setSelected] = useState<PlanOption['id']>('annual');
  const [busy, setBusy] = useState<'purchase' | 'restore' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (available && !status.active && plansState === 'idle') loadPlans();
  }, [available, status.active, plansState, loadPlans]);

  const atLimit = !status.active && subscriptions.filter((s) => s.status !== 'cancelled').length >= FREE_SUBSCRIPTION_LIMIT;
  const plan = plans.find((p) => p.id === selected) ?? plans[0];

  const buy = async () => {
    if (!plan) return;
    setBusy('purchase');
    setError(null);
    const res = await pro.purchase(plan);
    setBusy(null);
    if (res.ok) router.back();
    else setError(res.message);
  };

  const restore = async () => {
    setBusy('restore');
    setError(null);
    const res = await pro.restore();
    setBusy(null);
    if (!res.ok) setError(res.message);
    else if (res.active) notify('Pro restored', 'Renewly Pro is unlocked on this device.');
    else notify('Nothing to restore', `We couldn’t find a Renewly Pro subscription for this ${STORE_ACCOUNT}.`);
  };

  return (
    <ScrollView style={{ backgroundColor: c.surface }} contentContainerStyle={{ padding: space.xl, gap: space.lg }}>
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <View style={{ width: 64, height: 64, borderRadius: 18, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="star" size={32} color="#fff" />
        </View>
        <Text variant="title" style={{ textAlign: 'center' }}>
          {status.active ? 'You have Renewly Pro' : 'Renewly Pro'}
        </Text>
        <Text variant="callout" muted style={{ textAlign: 'center' }}>
          {status.active
            ? describeStatus(status)
            : atLimit
              ? `The free plan covers ${FREE_SUBSCRIPTION_LIMIT} subscriptions. Upgrade to track all of them.`
              : 'Everything you need to stay ahead of every recurring payment.'}
        </Text>
      </View>

      {status.active && status.billingIssue ? (
        <Card style={{ backgroundColor: c.warningSoft, borderColor: 'transparent' }}>
          <Text variant="footnote">
            The store couldn’t renew your subscription. Update your payment method in your {STORE_ACCOUNT} to keep Pro.
          </Text>
        </Card>
      ) : null}

      <Card style={{ gap: space.md }}>
        {FEATURES.map(([icon, label, ready]) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Ionicons name={icon} size={20} color={c.accent} />
            <Text variant="callout" style={{ flex: 1 }}>
              {label}
            </Text>
            {!ready ? <Badge label="Soon" tone="neutral" /> : null}
          </View>
        ))}
      </Card>

      {status.active ? (
        available ? (
          <Button title="Manage subscription" kind="secondary" onPress={() => pro.manage()} />
        ) : (
          <Button title="Turn off Pro preview" kind="plain" onPress={() => setPreferences({ pro: false })} />
        )
      ) : available ? (
        <>
          {pro.simulated ? (
            <Card style={{ backgroundColor: c.warningSoft, borderColor: 'transparent' }}>
              <Text variant="footnote">Test mode: purchases use RevenueCat’s Test Store. Nobody is charged.</Text>
            </Card>
          ) : null}

          {plansState === 'loading' || plansState === 'idle' ? (
            <ActivityIndicator color={c.accent} style={{ paddingVertical: space.xl }} />
          ) : plansState === 'error' || plans.length === 0 ? (
            <Card style={{ gap: space.md, alignItems: 'center' }}>
              <Text variant="callout" muted style={{ textAlign: 'center' }}>
                Couldn’t load plans from the store. Check your connection and try again.
              </Text>
              <Button title="Try again" kind="secondary" onPress={loadPlans} />
            </Card>
          ) : (
            <>
              <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
                {plans.map((p) => (
                  <PlanRow key={p.id} plan={p} selected={plan?.id === p.id} onPress={() => setSelected(p.id)} />
                ))}
              </View>
              {error ? (
                <Text variant="footnote" color={c.error} style={{ textAlign: 'center' }}>
                  {error}
                </Text>
              ) : null}
              <Button
                title={busy === 'purchase' ? 'Processing…' : plan?.trial ? `Start ${plan.trial}` : 'Subscribe'}
                disabled={!!busy || !plan}
                onPress={buy}
              />
              {plan ? (
                <Text variant="footnote" muted style={{ textAlign: 'center' }}>
                  {plan.trial ? `${capitalise(plan.trial)}, then ${plan.price}. ` : `${plan.price}. `}
                  Payment is charged to your {STORE_ACCOUNT}. The subscription renews automatically unless you cancel at
                  least 24 hours before the end of the current period. Manage or cancel it any time in your {STORE_ACCOUNT}{' '}
                  settings.
                </Text>
              ) : null}
            </>
          )}

          {error && plansState !== 'ready' ? (
            <Text variant="footnote" color={c.error} style={{ textAlign: 'center' }}>
              {error}
            </Text>
          ) : null}
          <Button title={busy === 'restore' ? 'Restoring…' : 'Restore purchases'} kind="plain" disabled={!!busy} onPress={restore} />
          <LegalLinks />
        </>
      ) : __DEV__ ? (
        <>
          <Card style={{ backgroundColor: c.warningSoft, borderColor: 'transparent' }}>
            <Text variant="footnote">
              RevenueCat isn’t set up in this build. “Preview Pro” unlocks Pro on this device for development only.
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
        <Card>
          <Text variant="callout" muted style={{ textAlign: 'center' }}>
            Renewly Pro is available in the Renewly app for iPhone and Android.
          </Text>
        </Card>
      )}

      <Button title={status.active ? 'Done' : 'Not now'} kind="plain" onPress={() => router.back()} />
    </ScrollView>
  );
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function LegalLinks() {
  const { c } = useTheme();
  const links = [
    ['Terms of Use', TERMS_URL],
    ['Privacy Policy', PRIVACY_URL],
  ].filter((l): l is [string, string] => !!l[1]);
  if (!links.length) return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.xl }}>
      {links.map(([label, url]) => (
        <Pressable key={label} accessibilityRole="link" onPress={() => Linking.openURL(url)}>
          <Text variant="footnote" color={c.accent}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function PlanRow({ plan, selected, onPress }: { plan: PlanOption; selected: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const note = [plan.trial ? capitalise(plan.trial) : null, plan.note].filter(Boolean).join(' · ');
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
        <Text variant="headline">{plan.title}</Text>
        {note ? (
          <Text variant="footnote" muted>
            {note}
          </Text>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        {plan.badge ? <Badge label={plan.badge} tone="success" /> : null}
        <Text variant="amount">{plan.price}</Text>
      </View>
    </Pressable>
  );
}
