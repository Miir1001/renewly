import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, Appearance, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useTheme } from '../components/theme';
import { WebDialogHost } from '../components/WebDialog';
import { useT } from '../i18n';
import { initCrashReporting, withCrashReporting } from '../lib/crash';
import { FxProvider } from '../fx/FxProvider';
import { ProProvider } from '../pro/ProProvider';
import { StoreProvider, useStore } from '../state/store';

/** Settings sub-screens; each sets its own translated title. */
const SETTINGS_SCREENS = ['personal', 'security', 'sync', 'notifications', 'subscription', 'history', 'privacy', 'connected', 'data'];

initCrashReporting();

function RootStack() {
  const { ready, preferences } = useStore();
  const { c, isDark } = useTheme();
  const { t } = useT();
  const appearance = preferences.appearance ?? 'system';

  // Tell iOS and Android too, so system pieces (alerts, date pickers, keyboard) match the chosen look.
  useEffect(() => {
    if (Platform.OS !== 'web') Appearance.setColorScheme?.(appearance === 'system' ? 'unspecified' : appearance);
  }, [appearance]);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface }}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  const base = isDark ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{ ...base, colors: { ...base.colors, primary: c.accent, background: c.surface, card: c.card, text: c.text, border: c.border } }}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerTintColor: c.accent, headerTitleStyle: { color: c.text }, headerShadowVisible: false }}>
        <Stack.Protected guard={preferences.onboarded}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="subscription/edit" options={{ presentation: 'modal', title: 'Subscription' }} />
          <Stack.Screen name="subscription/[id]" options={{ title: '', headerBackTitle: 'Back' }} />
          <Stack.Screen name="pro" options={{ presentation: 'modal', title: 'Renewly Pro' }} />
          <Stack.Screen name="account" options={{ presentation: 'modal', title: 'Account' }} />
          <Stack.Screen name="advisor" options={{ title: 'AI Advisor', headerBackTitle: 'Back' }} />
          <Stack.Screen name="scan" options={{ presentation: 'modal', title: 'Scan receipt' }} />
          <Stack.Screen name="import" options={{ presentation: 'modal', title: 'Import from Gmail' }} />
          {SETTINGS_SCREENS.map((name) => (
            <Stack.Screen key={name} name={`settings/${name}`} options={{ title: '', headerBackTitle: t('settings.title') }} />
          ))}
        </Stack.Protected>
        <Stack.Screen name="legal/[doc]" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Protected guard={!preferences.onboarded}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
      {Platform.OS === 'web' ? <WebDialogHost /> : null}
    </ThemeProvider>
  );
}

function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <ProProvider>
          <FxProvider>
            <RootStack />
          </FxProvider>
        </ProProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

export default withCrashReporting(RootLayout);
