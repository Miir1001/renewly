import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurView } from 'expo-blur';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import React from 'react';
import { Pressable, Text as RNText, View } from 'react-native';

import { openAddSubscription } from '../lib/nav';
import { useStore } from '../state/store';
import { radius, useTheme } from './theme';
import { tap, type IconName } from './ui';

export interface TabIcons {
  icon: IconName;
  iconActive: IconName;
}

/**
 * The floating Liquid Glass tab bar: a blurred, translucent pill with the
 * tabs, and a round + button beside it that adds a subscription (or opens the
 * paywall at the free plan limit).
 */
export function LiquidGlassTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  icons,
  addLabel,
}: BottomTabBarProps & { icons: Record<string, TabIcons>; addLabel: string }) {
  const { c, isDark } = useTheme();
  const { canAddMore } = useStore();

  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 16, right: 16, bottom: Math.max(insets.bottom, 12) + 4, flexDirection: 'row', alignItems: 'center', gap: 10 }}
    >
      <View
        style={{
          flex: 1,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: c.glassBorder,
          overflow: 'hidden',
          shadowColor: '#000',
          shadowOpacity: isDark ? 0.4 : 0.12,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 8,
        }}
      >
        <BlurView
          intensity={70}
          tint={isDark ? 'dark' : 'light'}
          style={{ flexDirection: 'row', padding: 5, backgroundColor: c.glassFill }}
          accessibilityRole="tablist"
        >
          {state.routes.map((route, index) => {
            const focused = index === state.index;
            const { options } = descriptors[route.key]!;
            const label = typeof options.title === 'string' ? options.title : route.name;
            const icon = icons[route.name];
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={`${label}, ${index + 1} / ${state.routes.length}`}
                onPress={() => {
                  tap();
                  const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (!focused && !event.defaultPrevented) navigateToTab(route.key);
                }}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: 7,
                  minHeight: 50,
                  borderRadius: radius.pill,
                  backgroundColor: focused ? c.glassActive : 'transparent',
                }}
              >
                {icon ? <Ionicons name={focused ? icon.iconActive : icon.icon} size={21} color={focused ? c.accent : c.textSecondary} /> : null}
                <RNText
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.2}
                  style={{ fontSize: 10, fontWeight: '600', marginTop: 2, color: focused ? c.text : c.textSecondary }}
                >
                  {label}
                </RNText>
              </Pressable>
            );
          })}
        </BlurView>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={addLabel}
        onPress={() => {
          tap();
          openAddSubscription(canAddMore);
        }}
        style={({ pressed }) => ({
          width: 56,
          height: 56,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: c.glassBorder,
          backgroundColor: c.accent,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: pressed ? 0.94 : 1 }],
          shadowColor: c.accent,
          shadowOpacity: 0.45,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        })}
      >
        <Ionicons name="add" size={30} color={c.onAccent} />
      </Pressable>
    </View>
  );
}
