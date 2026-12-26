import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';

import { AiError, askAdvisor } from '../ai/client';
import { aiErrorText } from '../ai/messages';
import { useAiGate } from '../components/ai/AiGate';
import { Notice } from '../components/settings/Notice';
import { radius, space, useTheme } from '../components/theme';
import { Button, Card, Chip, Field, Text } from '../components/ui';
import { useT } from '../i18n';
import { openPaywall } from '../lib/nav';
import { useRates } from '../fx/FxProvider';
import { useStore } from '../state/store';

const SUGGESTIONS = [
  'Which subscriptions could I cancel to save the most?',
  'Should any of my plans switch to yearly billing?',
  'Do any of my subscriptions overlap?',
  'What will I spend on subscriptions this year?',
];

interface Exchange {
  question: string;
  answer: string;
}

const MAX = 500;

export default function Advisor() {
  const { c } = useTheme();
  const { lang } = useT();
  const { subscriptions, preferences, today } = useStore();
  const { rates } = useRates();
  const gate = useAiGate('ai_advisor', 'AI Advisor');
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Exchange[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AiError | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);

  const ask = async (q: string) => {
    const text = q.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { result, remaining: left } = await askAdvisor({
        question: text,
        subscriptions,
        currency: preferences.currency,
        rates,
        language: lang,
        today,
      });
      setHistory((h) => [...h, { question: text, answer: result }]);
      setRemaining(left);
      setQuestion('');
    } catch (e) {
      const err = e instanceof AiError ? e : new AiError('ai_failed');
      setError(err);
      if (err.remaining !== undefined) setRemaining(err.remaining);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.surface }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: 'AI Advisor' }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}>
        <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="sparkles" size={22} color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="headline">Ask about your subscriptions</Text>
            <Text variant="footnote" muted>
              Answers use the {subscriptions.filter((s) => s.status !== 'cancelled').length} subscriptions you’ve added.
            </Text>
          </View>
        </View>

        {gate ?? (
          <>
            {history.map((h, i) => (
              <View key={i} style={{ gap: space.sm }}>
                <View style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: c.accent, borderRadius: radius.lg, padding: space.md }}>
                  <Text variant="subhead" color={c.onAccent}>
                    {h.question}
                  </Text>
                </View>
                <Card style={{ gap: space.sm }}>
                  <Text variant="body" selectable>
                    {h.answer}
                  </Text>
                </Card>
              </View>
            ))}

            {busy ? (
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <ActivityIndicator color={c.accent} />
                <Text variant="subhead" muted>
                  Thinking it through…
                </Text>
              </Card>
            ) : null}

            {error ? (
              <Notice
                tone={error.code === 'usage_limit' || error.code === 'pro_required' ? 'warning' : 'error'}
                title={aiErrorText(error)}
                action={error.code === 'pro_required' ? { title: 'Unlock Pro', onPress: () => openPaywall('ai_advisor') } : undefined}
              />
            ) : null}

            {!history.length && !busy ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {SUGGESTIONS.map((s) => (
                  <Chip key={s} label={s} onPress={() => ask(s)} />
                ))}
              </View>
            ) : null}

            <Field
              label="Your question"
              value={question}
              onChangeText={(v) => setQuestion(v.slice(0, MAX))}
              placeholder="e.g. Is Netflix worth keeping next to Disney+?"
              multiline
              style={{ minHeight: 80, textAlignVertical: 'top' }}
              hint={`${question.length}/${MAX}`}
              editable={!busy}
            />
            <Button title={busy ? 'Asking…' : 'Ask'} icon="send" disabled={busy || !question.trim()} onPress={() => ask(question)} />
            {remaining !== null ? (
              <Text variant="footnote" muted style={{ textAlign: 'center' }}>
                {remaining} question{remaining === 1 ? '' : 's'} left this month
              </Text>
            ) : null}
          </>
        )}

        <Text variant="footnote" muted style={{ textAlign: 'center' }}>
          Answers are written by Claude, an AI model, and can be wrong; check before you cancel anything. Only names, categories, prices and dates are
          sent, never notes or payment methods.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
