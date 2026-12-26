import Ionicons from '@expo/vector-icons/Ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';

import { isAppleSignInAvailable, isGoogleSignInAvailable, signInWithApple, signInWithGoogle, type SocialResult, webSignInReturn } from '../auth/social';

import { space, useTheme } from './theme';
import { Button, Card, Field, Text } from './ui';
import { isSyncConfigured, supabase } from '../sync/supabase';
import { useStore } from '../state/store';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function messageOf(e: unknown) {
  return e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String(e.message) : 'Something went wrong. Please try again.';
}

/** Sign in with Apple and Google, where this build has them set up. Renders nothing otherwise. */
function SocialSignIn({ busy, onStart, onResult, onError }: { busy: boolean; onStart: () => void; onResult: (r: SocialResult) => void; onError: (message: string) => void }) {
  const { c, isDark } = useTheme();
  const [apple, setApple] = useState(false);
  const google = isGoogleSignInAvailable();
  useEffect(() => {
    let live = true;
    isAppleSignInAvailable().then((ok) => live && setApple(ok));
    return () => {
      live = false;
    };
  }, []);
  if (!apple && !google) return null;

  const run = (fn: () => Promise<SocialResult>) => async () => {
    if (busy) return;
    onStart();
    try {
      onResult(await fn());
    } catch (e) {
      onError(messageOf(e));
    }
  };

  return (
    <View style={{ gap: space.md }}>
      {apple && Platform.OS === 'web' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with Apple"
          disabled={busy}
          onPress={run(signInWithApple)}
          style={({ pressed }) => ({
            height: 50,
            borderRadius: 12,
            backgroundColor: isDark ? '#FFFFFF' : '#000000',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: space.sm,
            opacity: busy ? 0.4 : pressed ? 0.8 : 1,
          })}
        >
          <Ionicons name="logo-apple" size={20} color={isDark ? '#000000' : '#FFFFFF'} />
          <Text variant="headline" color={isDark ? '#000000' : '#FFFFFF'}>
            Continue with Apple
          </Text>
        </Pressable>
      ) : apple ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={isDark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={12}
          style={{ height: 50, opacity: busy ? 0.4 : 1 }}
          onPress={run(signInWithApple)}
        />
      ) : null}
      {google ? <Button title="Continue with Google" icon="logo-google" kind="secondary" onPress={run(signInWithGoogle)} disabled={busy} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
        <Text variant="footnote" muted>
          or use your email
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
      </View>
    </View>
  );
}

/**
 * Sign in (or sign up: it's the same step) with Apple or Google where the
 * build has them set up, or with a one-time code sent by email, which works
 * everywhere (Expo Go and the web included).
 */
export function AccountForm({ onDone, intro }: { onDone: () => void; intro?: string }) {
  const { c } = useTheme();
  const { account, subscriptions, preferences, setPreferences } = useStore();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  // Back from Google or Apple on the web: show why sign-in failed, if it did.
  const [error, setError] = useState<string | null>(() => webSignInReturn()?.error ?? null);

  if (!isSyncConfigured || !supabase) {
    return (
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg }} style={{ backgroundColor: c.surface }}>
        <Text variant="title">Cloud sync isn’t set up</Text>
        <Text variant="callout" muted>
          This build has no Supabase project configured, so Renewly is running on this device only. See “Cloud sync” in the README.
        </Text>
      </ScrollView>
    );
  }

  if (account) {
    return (
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg }} style={{ backgroundColor: c.surface }}>
        <View style={{ alignItems: 'center', gap: space.md, marginTop: space.xl }}>
          <Ionicons name="checkmark-circle" size={56} color={c.success} />
          <Text variant="title">You’re signed in</Text>
          <Text variant="callout" muted style={{ textAlign: 'center' }}>
            {account.email ? `${account.email}. ` : ''}Your subscriptions now sync across your devices.
          </Text>
        </View>
        <Button title="Done" onPress={onDone} />
      </ScrollView>
    );
  }

  const sendCode = async () => {
    const value = email.trim().toLowerCase();
    if (!EMAIL.test(value)) return setError('Enter a valid email address.');
    setBusy(true);
    setError(null);
    const { error: e } = await supabase!.auth.signInWithOtp({ email: value, options: { shouldCreateUser: true } });
    setBusy(false);
    if (e) return setError(e.message);
    setEmail(value);
    setStep('code');
  };

  const socialResult = (r: SocialResult) => {
    // The page is leaving for Google or Apple: stay busy until it does.
    if (r.status === 'redirecting') return;
    setBusy(false);
    if (r.status === 'cancelled') return;
    // Apple shares the name only on the first sign-in, so keep it if we have no name yet.
    if (r.name && !preferences.name) setPreferences({ name: r.name });
    onDone();
  };

  const verify = async () => {
    const token = code.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) return setError('Enter the code from the email.');
    setBusy(true);
    setError(null);
    const { error: e } = await supabase!.auth.verifyOtp({ email, token, type: 'email' });
    setBusy(false);
    if (e) return setError(e.message);
    onDone();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.surface }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.xl, gap: space.lg }}>
        <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={step === 'email' ? 'cloud-outline' : 'mail-unread-outline'} size={28} color={c.accent} />
        </View>
        {step === 'email' ? (
          <>
            <View style={{ gap: space.sm }}>
              <Text variant="title">Sync across devices</Text>
              <Text variant="callout" muted>
                {intro ??
                  'Sign in to back up your subscriptions and use Renewly on your phone, tablet and the web. No password needed.'}
              </Text>
            </View>
            <SocialSignIn
              busy={busy}
              onStart={() => {
                setBusy(true);
                setError(null);
              }}
              onResult={socialResult}
              onError={(m) => {
                setBusy(false);
                setError(m);
              }}
            />
            <Field
              label="Email"
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                setError(null);
              }}
              placeholder="you@example.com"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              onSubmitEditing={sendCode}
              error={error ?? undefined}
            />
            <Button title={busy ? 'Sending…' : 'Email me a code'} onPress={sendCode} disabled={busy} />
            {subscriptions.length ? (
              <Card>
                <Text variant="footnote" muted>
                  The {subscriptions.length} subscription{subscriptions.length === 1 ? '' : 's'} on this device will be added to your account.
                </Text>
              </Card>
            ) : null}
          </>
        ) : (
          <>
            <View style={{ gap: space.sm }}>
              <Text variant="title">Check your email</Text>
              <Text variant="callout" muted>
                We sent a sign-in code to {email}. It expires in about an hour.
              </Text>
            </View>
            <Field
              label="Code"
              value={code}
              onChangeText={(t) => {
                setCode(t);
                setError(null);
              }}
              placeholder="123456"
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              autoFocus
              maxLength={10}
              onSubmitEditing={verify}
              error={error ?? undefined}
            />
            <Button title={busy ? 'Checking…' : 'Sign in'} onPress={verify} disabled={busy} />
            <Button
              title="Use a different email"
              kind="plain"
              onPress={() => {
                setStep('email');
                setCode('');
                setError(null);
              }}
            />
          </>
        )}
        <Text variant="footnote" muted style={{ textAlign: 'center' }}>
          We only use your email to sign you in. Your data is never sold or shared.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
