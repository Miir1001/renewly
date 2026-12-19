import Ionicons from '@expo/vector-icons/Ionicons';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Image, Platform, ScrollView, Switch, View } from 'react-native';

import { AiError, scanReceipt } from '../ai/client';
import { aiErrorText } from '../ai/messages';
import { type DraftField, receiptToDraft, type ReceiptDraft } from '../ai/receipt';
import { useAiGate } from '../components/ai/AiGate';
import { DateField } from '../components/DateField';
import { Notice } from '../components/settings/Notice';
import { radius, space, useTheme } from '../components/theme';
import { Button, Card, Chip, Field, Text } from '../components/ui';
import { CYCLE_PRESETS, presetFor } from '../lib/billing';
import { compareISO } from '../lib/dates';
import { CURRENCIES, parseAmount } from '../lib/money';
import { openPaywall } from '../lib/nav';
import { useStore } from '../state/store';

/** Longest side sent to the server. Plenty for reading a receipt, and keeps the upload small. */
const MAX_SIDE = 1600;

type Phase = { step: 'pick' } | { step: 'reading'; uri: string } | { step: 'review'; uri: string; draft: ReceiptDraft } | { step: 'not_receipt'; uri: string };

const CHECK = 'Not on the receipt: please check';

export default function Scan() {
  const { c } = useTheme();
  const store = useStore();
  const { preferences, today, canAddMore } = store;
  const gate = useAiGate('receipt_scanner', 'Receipt scanning');
  const [phase, setPhase] = useState<Phase>({ step: 'pick' });
  const [error, setError] = useState<AiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);

  const choose = async (source: 'camera' | 'library') => {
    setError(null);
    setNotice(null);
    const permission =
      source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setNotice(source === 'camera' ? 'Renewly needs camera access to photograph a receipt. You can allow it in Settings.' : 'Renewly needs photo access to pick a screenshot. You can allow it in Settings.');
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
    const picked = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    setPhase({ step: 'reading', uri: asset.uri });
    try {
      let context = ImageManipulator.manipulate(asset.uri);
      const longest = Math.max(asset.width, asset.height);
      if (longest > MAX_SIDE) context = context.resize(asset.width >= asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
      const image = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
      if (!image.base64) throw new AiError('bad_request');
      const { result, remaining: left } = await scanReceipt({ base64: image.base64, mediaType: 'image/jpeg' });
      setRemaining(left);
      if (!result.is_subscription) setPhase({ step: 'not_receipt', uri: asset.uri });
      else setPhase({ step: 'review', uri: asset.uri, draft: receiptToDraft(result, today, preferences.currency) });
    } catch (e) {
      const err = e instanceof AiError ? e : new AiError('bad_request');
      setError(err);
      if (err.remaining !== undefined) setRemaining(err.remaining);
      setPhase({ step: 'pick' });
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Stack.Screen options={{ title: 'Scan receipt' }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}>
        {gate ?? (
          <>
            {phase.step === 'pick' ? (
              <>
                <Card style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
                  <View style={{ width: 56, height: 56, borderRadius: radius.lg, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="receipt-outline" size={28} color={c.accent} />
                  </View>
                  <Text variant="headline" style={{ textAlign: 'center' }}>
                    Add a subscription from a receipt
                  </Text>
                  <Text variant="subhead" muted style={{ textAlign: 'center' }}>
                    Photograph a receipt, or pick a screenshot of an App Store, Google Play or email confirmation. You’ll check everything before it’s
                    saved.
                  </Text>
                </Card>
                {Platform.OS !== 'web' ? <Button title="Take photo" icon="camera" onPress={() => choose('camera')} /> : null}
                <Button title="Choose from photos" icon="images" kind={Platform.OS === 'web' ? 'primary' : 'secondary'} onPress={() => choose('library')} />
              </>
            ) : null}

            {phase.step === 'reading' ? (
              <Card style={{ alignItems: 'center', gap: space.md }}>
                <Image source={{ uri: phase.uri }} style={{ width: '100%', height: 220, borderRadius: radius.md }} resizeMode="contain" />
                <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
                  <ActivityIndicator color={c.accent} />
                  <Text variant="subhead" muted>
                    Reading the receipt…
                  </Text>
                </View>
              </Card>
            ) : null}

            {phase.step === 'not_receipt' ? (
              <>
                <Notice tone="warning" title="This doesn’t look like a subscription receipt" body="Try a clearer photo, or a screenshot of the confirmation email." />
                <Button title="Try another image" icon="refresh" onPress={() => setPhase({ step: 'pick' })} />
              </>
            ) : null}

            {phase.step === 'review' ? (
              <Review
                key={phase.uri}
                initial={phase.draft}
                today={today}
                onRetake={() => setPhase({ step: 'pick' })}
                onSave={(input) => {
                  if (!canAddMore) {
                    openPaywall('unlimited_subscriptions');
                    return;
                  }
                  const sub = store.add({ ...input, status: 'active', reminderOffsets: preferences.defaultReminderOffsets });
                  router.replace(`/subscription/${sub.id}`);
                }}
              />
            ) : null}

            {notice ? <Notice tone="warning" title={notice} /> : null}
            {error ? (
              <Notice
                tone={error.code === 'usage_limit' || error.code === 'pro_required' ? 'warning' : 'error'}
                title={aiErrorText(error)}
                action={error.code === 'pro_required' ? { title: 'Unlock Pro', onPress: () => openPaywall('receipt_scanner') } : undefined}
              />
            ) : null}
            {remaining !== null ? (
              <Text variant="footnote" muted style={{ textAlign: 'center' }}>
                {remaining} scan{remaining === 1 ? '' : 's'} left this month
              </Text>
            ) : null}
          </>
        )}
        <Text variant="footnote" muted style={{ textAlign: 'center' }}>
          The image is read by Claude, an AI model, on Renewly’s server and isn’t stored. Cover card numbers before you take the photo.
        </Text>
      </ScrollView>
    </View>
  );
}

type SaveInput = Pick<ReceiptDraft, 'serviceId' | 'category' | 'cycle' | 'nextDate' | 'isTrial' | 'url' | 'cancelUrl'> & {
  name: string;
  amountMinor: number;
  currency: string;
  notes?: string;
};

function Review({ initial, today, onSave, onRetake }: { initial: ReceiptDraft; today: string; onSave: (input: SaveInput) => void; onRetake: () => void }) {
  const { c } = useTheme();
  const [d, setD] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  const set = (patch: Partial<ReceiptDraft>) => setD((x) => ({ ...x, ...patch }));
  const missing = (f: DraftField) => initial.missing.includes(f);
  const amountMinor = parseAmount(d.amount, d.currency);
  const errors = {
    name: !d.name.trim() ? 'Enter a name' : undefined,
    amount: amountMinor === null || amountMinor <= 0 ? 'Enter the price, e.g. 9.99' : undefined,
    date: compareISO(d.nextDate, today) < 0 ? 'Pick today or a future date' : undefined,
  };
  const valid = !errors.name && !errors.amount && !errors.date;
  const preset = presetFor(d.cycle);

  return (
    <>
      <Notice
        tone={initial.missing.length ? 'warning' : 'success'}
        title={initial.missing.length ? 'Check the highlighted fields' : 'Read from your receipt'}
        body="Nothing is saved until you tap Add subscription."
      />
      <Card style={{ gap: space.lg }}>
        <Field
          label="Name"
          value={d.name}
          onChangeText={(name) => set({ name })}
          error={submitted ? errors.name : undefined}
          hint={missing('name') ? CHECK : undefined}
        />
        <Field
          label={`Price (${d.currency})`}
          value={d.amount}
          onChangeText={(amount) => set({ amount })}
          keyboardType="decimal-pad"
          error={submitted ? errors.amount : undefined}
          hint={missing('amount') ? CHECK : undefined}
        />
        <View style={{ gap: 6 }}>
          <Text variant="footnote" muted style={{ fontWeight: '600' }}>
            Currency{missing('currency') ? ` · ${CHECK}` : ''}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
            {CURRENCIES.map((cur) => (
              <Chip key={cur.code} label={cur.code} selected={d.currency === cur.code} onPress={() => set({ currency: cur.code })} />
            ))}
          </ScrollView>
        </View>
        <View style={{ gap: 6 }}>
          <Text variant="footnote" muted style={{ fontWeight: '600' }}>
            Billing{missing('cycle') ? ` · ${CHECK}` : ''}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {CYCLE_PRESETS.map((p) => (
              <Chip key={p.id} label={p.label} selected={preset === p.id} onPress={() => set({ cycle: p.cycle })} />
            ))}
          </View>
        </View>
        <DateField
          label={d.isTrial ? 'Trial ends' : 'Next payment'}
          value={d.nextDate}
          onChange={(nextDate) => set({ nextDate })}
          today={today}
          hint={submitted && errors.date ? errors.date : missing('date') ? CHECK : undefined}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="body">Free trial</Text>
          <Switch value={d.isTrial} onValueChange={(isTrial) => set({ isTrial })} trackColor={{ true: c.accent }} />
        </View>
        {d.notes ? (
          <Text variant="footnote" muted>
            From the receipt: {d.notes}
          </Text>
        ) : null}
      </Card>
      <Button
        title="Add subscription"
        icon="add"
        onPress={() => {
          setSubmitted(true);
          if (!valid || amountMinor === null) return;
          onSave({
            name: d.name.trim(),
            serviceId: d.serviceId,
            category: d.category,
            amountMinor,
            currency: d.currency,
            cycle: d.cycle,
            nextDate: d.nextDate,
            isTrial: d.isTrial,
            url: d.url,
            cancelUrl: d.cancelUrl,
            notes: d.notes,
          });
        }}
      />
      <Button title="Scan another" kind="plain" onPress={onRetake} />
    </>
  );
}
