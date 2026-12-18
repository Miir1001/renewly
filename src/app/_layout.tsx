import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useTheme } from "../components/theme";
import { ProProvider } from "../pro/ProProvider";
import { StoreProvider, useStore } from "../state/store";

function RootStack() {
  const { ready, preferences } = useStore();
  const { c, isDark } = useTheme();

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: c.surface,
        }}
      >
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  const base = isDark ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: c.accent,
          background: c.surface,
          card: c.card,
          text: c.text,
          border: c.border,
        },
      }}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerTintColor: c.accent,
          headerTitleStyle: { color: c.text },
          headerShadowVisible: false,
        }}
      >
        <Stack.Protected guard={preferences.onboarded}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="subscription/edit"
            options={{ presentation: "modal", title: "Subscription" }}
          />
          <Stack.Screen
            name="subscription/[id]"
            options={{ title: "", headerBackTitle: "Back" }}
          />
          <Stack.Screen
            name="pro"
            options={{ presentation: "modal", title: "Renewly Pro" }}
          />
          <Stack.Screen
            name="account"
            options={{ presentation: "modal", title: "Account" }}
          />
          <Stack.Screen
            name="import"
            options={{ presentation: "modal", title: "Import from Gmail" }}
          />
        </Stack.Protected>
        <Stack.Protected guard={!preferences.onboarded}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <ProProvider>
          <RootStack />
        </ProProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
