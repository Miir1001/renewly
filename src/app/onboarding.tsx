import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { webSignInReturn } from '../auth/social';
import { AccountForm } from '../components/AccountForm';
import { DateField } from '../components/DateField';
import { space, useTheme } from '../components/theme';
import { Button, Card, Chip, Field, Monogram, Text, type IconName } from '../components/ui';
import { CATALOG } from '../data/catalog';
import { addDays } from '../lib/dates';
import { CURRENCIES, parseAmount } from '../lib/money';
import { requestNotificationPermission } from '../lib/notifications';
import { REMINDER_OPTIONS } from '../lib/reminders';
import { FREE_SUBSCRIPTION_LIMIT } from '../lib/types';
import { isSyncConfigured } from '../sync/supabase';
import { useStore } from '../state/store';

const STEPS = ['welcome', 'currency', 'services', 'details', 'reminders'] as const;
type Step = (typeof STEPS)[number] | 'signin';

const POPULAR = ['netflix', 'spotify', 'youtube-premium', 'icloud', 'google-one', 'chatgpt', 'claude', 'microsoft-365', 'adobe-cc', 'disney-plus', 'notion', 'gym'];

interface Draft {
  serviceId: string;
  amount: string;
  nextDate: string;
}

export default function Onboarding() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { preferences, setPreferences, add, today, account, syncStatus } = useStore();
  // Back from Google or Apple sign-in on the web: carry on where it started.
  const [chosenStep, setStep] = useState<Step>(() => (webSignInReturn()?.path === '/onboarding' ? 'signin' : 'welcome'));
  // After signing in from here: wait for the first sync. An existing account
  // marks the device onboarded (and the app moves to the tabs); a brand-new
  // one carries on with setup.
  const firstSyncDone = syncStatus.state === 'error' || (syncStatus.state === 'idle' && !!syncStatus.lastSyncedAt);
  const step: Step = chosenStep === 'signin' && account && firstSyncDone ? 'currency' : chosenStep;
  const [currency, setCurrency] = useState(preferences.currency || guessCurrency());
  const [picked, setPicked] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [offsets, setOffsets] = useState<number[]>(preferences.defaultReminderOffsets);

  const index = STEPS.indexOf(step as (typeof STEPS)[number]);
  const go = (s: Step) => setStep(s);

  const draftFor = (id: string): Draft => drafts[id] ?? { serviceId: id, amount: '', nextDate: addDays(today, 14) };
  const validDrafts = picked.map(draftFor).filter((d) => parseAmount(d.amount, currency) !== null);

  const finish = async () => {
    for (const d of validDrafts) {
      const s = CATALOG.find((x) => x.id === d.serviceId)!;
      add({
        name: s.name,
        serviceId: s.id,
        category: s.category,
        amountMinor: parseAmount(d.amount, currency)!,
        currency,
        cycle: { unit: 'month', count: 1 },
        nextDate: d.nextDate,
        isTrial: false,
        status: 'active',
        reminderOffsets: offsets,
        url: s.website || undefined,
        cancelUrl: s.cancelUrl,
      });
    }
    const granted = offsets.length ? await requestNotificationPermission() : false;
    setPreferences({
      currency,
      defaultReminderOffsets: offsets,
      notificationsEnabled: granted || Platform.OS === 'web',
      onboarded: true,
    });
  };

  if (step === 'signin') {
    return (
      <View style={{ flex: 1, backgroundColor: c.surface, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        {account ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl }}>
            <ActivityIndicator color={c.accent} />
            <Text variant="callout" muted style={{ textAlign: 'center' }}>
              Restoring your subscriptions…
            </Text>
          </View>
        ) : (
          <>
            <View style={{ flex: 1 }}>
              <AccountForm onDone={() => {}} intro="Sign in to the account you used before to restore your subscriptions." />
            </View>
            <View style={{ padding: space.xl, paddingTop: 0 }}>
              <Button title="Back" kind="plain" onPress={() => go('welcome')} />
            </View>
          </>
        )}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.surface, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {step !== 'welcome' ? (
        <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: space.lg, paddingTop: space.md }}>
          {STEPS.slice(1).map((s, i) => (
            <View key={s} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < index ? c.accent : c.border }} />
          ))}
        </View>
      ) : null}

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.xl, gap: space.lg, flexGrow: 1 }}>
        {step === 'welcome' ? (
          <View style={{ flex: 1, justifyContent: 'center', gap: space.xl }}>
            <View style={{ width: 72, height: 72, borderRadius: 20, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="repeat" size={38} color="#fff" />
            </View>
            <View style={{ gap: space.sm }}>
              <Text variant="largeTitle">Renewly</Text>
              <Text variant="title" muted style={{ fontWeight: '500' }}>
                Subscriptions under control.
              </Text>
            </View>
            {(
              [
                ['wallet-outline', 'Know what you pay', 'Every subscription and its real monthly cost in one place.'],
                ['notifications-outline', 'Know when you pay', 'Reminders before renewals and before free trials end.'],
                ['bulb-outline', 'Know what to keep', 'Spot overlaps, price rises and big annual renewals.'],
              ] as [IconName, string, string][]
            ).map(([icon, title, body]) => (
              <View key={title} style={{ flexDirection: 'row', gap: space.md }}>
                <Ionicons name={icon} size={26} color={c.accent} />
                <View style={{ flex: 1 }}>
                  <Text variant="headline">{title}</Text>
                  <Text variant="subhead" muted>
                    {body}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {step === 'currency' ? (
          <>
            <Header title="Your currency" body="Totals and reports use this currency. You can still add subscriptions billed in other currencies." />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {CURRENCIES.map((cur) => (
                <Chip key={cur.code} label={`${cur.code} · ${cur.name}`} selected={currency === cur.code} onPress={() => setCurrency(cur.code)} />
              ))}
            </View>
          </>
        ) : null}

        {step === 'services' ? (
          <>
            <Header title="What do you pay for?" body={`Tap the services you use. You can add custom ones and change details later.`} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
              {POPULAR.map((id) => {
                const s = CATALOG.find((x) => x.id === id)!;
                const on = picked.includes(id);
                const full = !on && picked.length >= FREE_SUBSCRIPTION_LIMIT;
                return (
                  <Card
                    key={id}
                    style={{
                      width: '30%',
                      flexGrow: 1,
                      alignItems: 'center',
                      gap: space.sm,
                      padding: space.md,
                      borderWidth: on ? 2 : 1,
                      borderColor: on ? c.accent : c.border,
                      opacity: full ? 0.4 : 1,
                    }}
                    onPress={() => !full && setPicked((p) => (on ? p.filter((x) => x !== id) : [...p, id]))}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: full }}
                    accessibilityLabel={s.name}
                  >
                    <Monogram name={s.name} color={s.color} size={40} />
                    <Text variant="caption" numberOfLines={1} style={{ textAlign: 'center' }}>
                      {s.name}
                    </Text>
                    {on ? (
                      <View style={{ position: 'absolute', top: 6, right: 6 }}>
                        <Ionicons name="checkmark-circle" size={18} color={c.accent} />
                      </View>
                    ) : null}
                  </Card>
                );
              })}
            </View>
          </>
        ) : null}

        {step === 'details' ? (
          <>
            <Header title="What do you pay?" body="Enter the monthly price you actually pay and when it next renews. Skip any you're unsure about." />
            {picked.map((id) => {
              const s = CATALOG.find((x) => x.id === id)!;
              const d = draftFor(id);
              const set = (patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [id]: { ...d, ...patch } }));
              return (
                <Card key={id} style={{ gap: space.md }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                    <Monogram name={s.name} color={s.color} size={36} />
                    <Text variant="headline" style={{ flex: 1 }}>
                      {s.name}
                    </Text>
                  </View>
                  <Field label={`Monthly price (${currency})`} value={d.amount} onChangeText={(amount) => set({ amount })} keyboardType="decimal-pad" placeholder="0.00" />
                  <DateField label="Next payment" value={d.nextDate} onChange={(nextDate) => set({ nextDate })} today={today} />
                </Card>
              );
            })}
          </>
        ) : null}

        {step === 'reminders' ? (
          <>
            <Header title="When should we remind you?" body="We'll notify you before each renewal. You can change this for each subscription." />
            <View style={{ gap: space.sm }}>
              {REMINDER_OPTIONS.map((o) => {
                const on = offsets.includes(o.days);
                return (
                  <Card
                    key={o.days}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, borderColor: on ? c.accent : c.border, borderWidth: on ? 2 : 1 }}
                    onPress={() => setOffsets((x) => (on ? x.filter((d) => d !== o.days) : [...x, o.days].sort((a, b) => b - a)))}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                  >
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? c.accent : c.textSecondary} />
                    <Text variant="body">{o.label}</Text>
                  </Card>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>

      <View style={{ padding: space.xl, paddingTop: space.md, gap: space.sm }}>
        {step === 'welcome' ? <Button title="Get started" onPress={() => go('currency')} /> : null}
        {step === 'currency' ? <Button title="Continue" onPress={() => go('services')} /> : null}
        {step === 'services' ? (
          <Button title={picked.length ? `Continue with ${picked.length}` : 'Skip for now'} onPress={() => go(picked.length ? 'details' : 'reminders')} />
        ) : null}
        {step === 'details' ? (
          <Button title={validDrafts.length === picked.length ? 'Continue' : `Continue (${validDrafts.length} of ${picked.length} filled)`} onPress={() => go('reminders')} />
        ) : null}
        {step === 'reminders' ? <Button title={offsets.length ? 'Allow reminders & finish' : 'Finish'} onPress={finish} /> : null}
        {step !== 'welcome' ? (
          <Button title="Back" kind="plain" onPress={() => go(step === 'reminders' && !picked.length ? 'services' : STEPS[Math.max(0, index - 1)])} />
        ) : (
          <>
            {isSyncConfigured ? (
              <Button title="I already have an account" kind="plain" onPress={() => go('signin')} />
            ) : null}
            <Text variant="footnote" muted style={{ textAlign: 'center' }}>
              No account or bank login needed. Your data stays on this device unless you turn on sync.
            </Text>
          </>
        )}
      </View>
    </View>
  );
}

function Header({ title, body }: { title: string; body: string }) {
  return (
    <View style={{ gap: space.sm, marginBottom: space.sm }}>
      <Text variant="title">{title}</Text>
      <Text variant="callout" muted>
        {body}
      </Text>
    </View>
  );
}

function guessCurrency(): string {
  try {
    const locale = Intl.NumberFormat().resolvedOptions().locale;
    const region = locale.split('-')[1];
    const map: Record<string, string> = { US: 'USD', GB: 'GBP', UZ: 'UZS', RU: 'RUB', KZ: 'KZT', TR: 'TRY', AE: 'AED', IN: 'INR', JP: 'JPY', KR: 'KRW', CA: 'CAD', AU: 'AUD', CH: 'CHF', PL: 'PLN', BR: 'BRL', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR' };
    return (region && map[region]) || 'USD';
  } catch {
    return 'USD';
  }
}
