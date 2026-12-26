import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { openPaywall } from '../../lib/nav';
import { usePro } from '../../pro/ProProvider';
import { radius, space, useTheme } from '../theme';
import { tap, Text, type IconName } from '../ui';

/** Home shortcuts: Scan receipt, AI Advisor and Calendar. The AI ones open the paywall on the free plan. */
export function QuickActions() {
  const { c } = useTheme();
  const pro = usePro().status.active;
  const actions: { icon: IconName; label: string; onPress: () => void; locked?: boolean }[] = [
    { icon: 'scan-outline', label: 'Scan receipt', locked: !pro, onPress: () => (pro ? router.push('/scan') : openPaywall('receipt_scanner')) },
    { icon: 'sparkles-outline', label: 'AI Advisor', locked: !pro, onPress: () => (pro ? router.push('/advisor') : openPaywall('ai_advisor')) },
    { icon: 'calendar-outline', label: 'Calendar', onPress: () => router.push('/calendar') },
  ];
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      {actions.map((a) => (
        <Pressable
          key={a.label}
          accessibilityRole="button"
          accessibilityLabel={a.locked ? `${a.label}, Renewly Pro` : a.label}
          onPress={() => {
            tap();
            a.onPress();
          }}
          style={({ pressed }) => ({
            flex: 1,
            alignItems: 'center',
            gap: 6,
            paddingVertical: space.md,
            borderRadius: radius.lg,
            backgroundColor: c.card,
            borderWidth: 1,
            borderColor: c.border,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={a.icon} size={20} color={c.accent} />
            {a.locked ? (
              <View style={{ position: 'absolute', right: -4, top: -4, width: 18, height: 18, borderRadius: 9, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="lock-closed" size={11} color={c.textSecondary} />
              </View>
            ) : null}
          </View>
          <Text variant="footnote" style={{ fontWeight: '600' }} numberOfLines={1}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
