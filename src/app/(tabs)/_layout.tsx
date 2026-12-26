import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import React from 'react';

import { LiquidGlassTabBar } from '../../components/LiquidGlassTabBar';
import { useTheme } from '../../components/theme';
import type { IconName } from '../../components/ui';
import { useT, type StringKey } from '../../i18n';

const TABS: { name: string; title: StringKey; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', title: 'tabs.home', icon: 'home-outline', iconActive: 'home' },
  { name: 'subscriptions', title: 'tabs.subs', icon: 'layers-outline', iconActive: 'layers' },
  { name: 'calendar', title: 'tabs.calendar', icon: 'calendar-outline', iconActive: 'calendar' },
  { name: 'insights', title: 'tabs.insights', icon: 'pie-chart-outline', iconActive: 'pie-chart' },
  { name: 'profile', title: 'tabs.settings', icon: 'settings-outline', iconActive: 'settings' },
];

const ICONS = Object.fromEntries(TABS.map((t) => [t.name, { icon: t.icon, iconActive: t.iconActive }]));

export default function TabLayout() {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <Tabs
      tabBar={(props) => <LiquidGlassTabBar {...props} icons={ICONS} addLabel={t('tabs.add')} />}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.textSecondary,
        sceneStyle: { backgroundColor: c.surface },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: t(tab.title),
            tabBarIcon: ({ color, focused, size }) => <Ionicons name={focused ? tab.iconActive : tab.icon} size={size} color={color as string} />,
          }}
        />
      ))}
    </Tabs>
  );
}
