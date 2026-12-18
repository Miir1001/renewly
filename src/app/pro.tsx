import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, View } from 'react-native';

import { radius, space, useTheme } from '../components/theme';
import { Badge, Button, Card, Text, type IconName } from '../components/ui';
import { FREE_SUBSCRIPTION_LIMIT } from '../lib/types';
import { paywallCopy, paywallTrigger, type PaywallTrigger } from '../pro/features';
import { ctaTitle, describeStatus, planTag, planTerms, type PlanOption } from '../pro/plans';
import { usePro } from '../pro/ProProvider';
import { useStore } from '../state/store';
import { logPaywallEvent } from '../sync/supabase';

type Flagship = {
  icon: IconName;
  title: string;
  body: string;
  features: PaywallTrigger[];
  ready: boolean;
};

/** The Pro benefits, flagship first. `ready: false` ones are on the roadmap and labelled “Soon”. */
const FLAGSHIP: Flagship[] = [
  {
    icon: 'sparkles-outline',
    title: 'AI Subscription Advisor',
    body: 'Personalized spending recommendations',
    features: ['ai_advisor'],
    ready: false,
  },
  {
    icon: 'scan-outline',
    title: 'Automatic Detection',
    body: 'Import and recognize recurring payments',
    features: ['receipt_scanner', 'automatic_detection'],
    ready: false,
  },
  {
    icon: 'analytics-outline',
    title: 'Advanced Analytics',
    body: 'Understand spending and future costs',
    features: ['advanced_analytics', 'spending_forecast', 'multi_currency'],
    ready: true,
  },
  {
    icon: 'trending-up-outline',
    title: 'Price & Renewal Intelligence',
    body: 'Stay ahead of changes and deadlines',
    features: ['price_monitoring'],
    ready: true,
  },
  {
    icon: 'document-text-outline',
    title: 'Monthly Reports',
    body: 'Your complete subscription report',
    features: ['financial_reports', 'report_export'],
    ready: false,
  },
  {
    icon: 'infinite-outline',
    title: 'Unlimited subscriptions',
    body: `Track more than ${FREE_SUBSCRIPTION_LIMIT}, synced to all your devices`,
    features: ['unlimited_subscriptions', 'advanced_cloud_backup'],
    ready: true,
  },
];

const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;
const STORE_ACCOUNT = Platform.select({
  ios: 'Apple Account',
  android: 'Google Play account',
  default: 'store account',
});

function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

/**
 * The paywall, and the Pro status screen for subscribers. Opened with
 * `?feature=…` (see openPaywall), its headline speaks to what the user tried to do.
 */
export default function Pro() {
  const { c } = useTheme();
  const { setPreferences } = useStore();
  const pro = usePro();
  const { status, available, plans, plansState, loadPlans } = pro;
  const trigger = paywallTrigger(useLocalSearchParams().feature);
  const copy = paywallCopy(trigger);
  const [selected, setSelected] = useState<PlanOption['id']>('annual');
  const [busy, setBusy] = useState<'purchase' | 'restore' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (available && !status.active && plansState === 'idle') loadPlans();
  }, [available, status.active, plansState, loadPlans]);

  const subscribed = status.active;
  useEffect(() => {
    if (!subscribed) logPaywallEvent({ trigger, action: 'view' });
  }, [trigger, subscribed]);

  const plan = plans.find((p) => p.id === selected) ?? plans[0];

  const buy = async () => {
    if (!plan) return;
    setBusy('purchase');
    setError(null);
    logPaywallEvent({ trigger, action: 'purchase_start', plan: plan.id });
    const res = await pro.purchase(plan);
    setBusy(null);
    logPaywallEvent({
      trigger,
      action: res.ok ? 'purchase_success' : res.message ? 'purchase_error' : 'purchase_cancel',
      plan: plan.id,
    });
    if (res.ok) router.back();
    else setError(res.message);
  };

  const restore = async () => {
    setBusy('restore');
    setError(null);
    const res = await pro.restore();
    setBusy(null);
    if (!res.ok) setError(res.message);
    else if (res.active) {
      logPaywallEvent({ trigger, action: 'restore_success' });
      notify('Pro restored', 'Renewly Pro is unlocked on this device.');
    } else notify('Nothing to restore', `We couldn’t find a Renewly Pro subscription for this ${STORE_ACCOUNT}.`);
  };

  const close = () => {
    if (!subscribed) logPaywallEvent({ trigger, action: 'close' });
    router.back();
  };

  return (
    <ScrollView style={{ backgroundColor: c.surface }} contentContainerStyle={{ padding: space.xl, gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        <Text variant="caption" color={c.accent} style={{ letterSpacing: 1 }}>
          RENEWLY PRO
        </Text>
        <Text variant="title" style={{ fontSize: 28, lineHeight: 34 }}>
          {subscribed ? (status.trial ? 'Your Pro trial is on' : 'You have Renewly Pro') : copy.title}
        </Text>
        <Text variant="callout" muted>
          {subscribed ? describeStatus(status) : copy.subtitle}
        </Text>
      </View>

      {subscribed && status.billingIssue ? (
        <Card style={{ backgroundColor: c.warningSoft, borderColor: 'transparent' }}>
          <Text variant="footnote">
            The store couldn’t renew your subscription. Update your payment method in your {STORE_ACCOUNT} to keep Pro.
          </Text>
        </Card>
      ) : null}

      <Card style={{ gap: space.lg }}>
        {FLAGSHIP.map((f) => {
          const focus = f.features.includes(trigger);
          return (
            <View
              key={f.title}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: radius.sm,
                  backgroundColor: focus ? c.accent : c.accentSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name={f.icon} size={19} color={focus ? c.onAccent : c.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="headline">{f.title}</Text>
                <Text variant="footnote" muted>
                  {f.body}
                </Text>
              </View>
              {!f.ready ? <Badge label="Soon" tone="neutral" /> : null}
            </View>
          );
        })}
      </Card>

      {subscribed ? (
        available ? (
          <Button title="Manage subscription" kind="secondary" onPress={() => pro.manage()} />
        ) : (
          <Button title="Turn off Pro preview" kind="plain" onPress={() => setPreferences({ pro: false })} />
        )
      ) : available ? (
        <>
          {pro.simulated ? (
            <Card
              style={{
                backgroundColor: c.warningSoft,
                borderColor: 'transparent',
              }}
            >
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
              <Text variant="headline">Choose your plan</Text>
              <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
                {plans.map((p) => (
                  <PlanCard key={p.id} plan={p} selected={plan?.id === p.id} onPress={() => setSelected(p.id)} />
                ))}
              </View>
              {error ? (
                <Text variant="footnote" color={c.error} style={{ textAlign: 'center' }}>
                  {error}
                </Text>
              ) : null}
              <View style={{ gap: space.xs }}>
                <Button
                  title={busy === 'purchase' ? 'Processing…' : plan ? ctaTitle(plan) : 'Subscribe'}
                  disabled={!!busy || !plan}
                  onPress={buy}
                />
                {plan ? (
                  <Text variant="footnote" muted style={{ textAlign: 'center' }}>
                    {plan.title} plan · {plan.trial ? `${plan.price} after trial` : plan.price}
                  </Text>
                ) : null}
              </View>
              {plan ? (
                <Text variant="caption" muted style={{ textAlign: 'center', fontWeight: '400' }}>
                  {plan.trial ? `${capitalise(plan.trial)}, then ${plan.price}. ` : `${plan.price}. `}
                  Payment is charged to your {STORE_ACCOUNT}. The subscription renews automatically unless you cancel at least 24 hours
                  before the end of the current period. Manage or cancel it any time in your {STORE_ACCOUNT} settings.
                </Text>
              ) : null}
            </>
          )}

          {error && plansState !== 'ready' ? (
            <Text variant="footnote" color={c.error} style={{ textAlign: 'center' }}>
              {error}
            </Text>
          ) : null}
          <FooterLinks onRestore={busy ? undefined : restore} restoring={busy === 'restore'} />
        </>
      ) : __DEV__ ? (
        <>
          <Card
            style={{
              backgroundColor: c.warningSoft,
              borderColor: 'transparent',
            }}
          >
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

      <Button title={subscribed ? 'Done' : 'Not now'} kind="plain" onPress={close} />
    </ScrollView>
  );
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function FooterLinks({ onRestore, restoring }: { onRestore?: () => void; restoring: boolean }) {
  const { c } = useTheme();
  const links: [string, () => void][] = [[restoring ? 'Restoring…' : 'Restore purchases', () => onRestore?.()]];
  if (TERMS_URL) links.push(['Terms of Use', () => Linking.openURL(TERMS_URL)]);
  if (PRIVACY_URL) links.push(['Privacy Policy', () => Linking.openURL(PRIVACY_URL)]);
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        gap: space.sm,
      }}
    >
      {links.map(([label, onPress], i) => (
        <React.Fragment key={label}>
          {i > 0 ? (
            <Text variant="footnote" muted>
              ·
            </Text>
          ) : null}
          <Pressable accessibilityRole={i === 0 ? 'button' : 'link'} disabled={i === 0 && !onRestore} onPress={onPress} hitSlop={8}>
            <Text variant="footnote" color={c.accent}>
              {label}
            </Text>
          </Pressable>
        </React.Fragment>
      ))}
    </View>
  );
}

/** One plan, with its full price and renewal terms in plain sight (not in fine print). */
function PlanCard({ plan, selected, onPress }: { plan: PlanOption; selected: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const terms = planTerms(plan);
  const tag = planTag(plan);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.lg,
        backgroundColor: c.card,
        borderWidth: 2,
        borderColor: selected ? c.accent : c.border,
      }}
    >
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={22}
        color={selected ? c.accent : c.textSecondary}
        style={{ marginTop: 1 }}
      />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text variant="headline">{plan.title}</Text>
          {tag ? <Badge label={tag} tone={plan.trial ? 'info' : 'success'} /> : null}
        </View>
        <Text variant="title">{plan.price}</Text>
        <Text variant="footnote" muted>
          {terms}
        </Text>
      </View>
    </Pressable>
  );
}
