import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { ActivityIndicator, Pressable, Switch, View } from 'react-native';

import { space, useTheme } from '../theme';
import { tap, Text, type IconName } from '../ui';

export type RowTone = 'blue' | 'green' | 'orange' | 'red' | 'gray' | 'purple' | 'teal';

const TONES: Record<RowTone, string> = {
  blue: '#3478F6',
  green: '#26A269',
  orange: '#E5A33B',
  red: '#E05B60',
  gray: '#8E949E',
  purple: '#7B61FF',
  teal: '#2AA9B8',
};

/**
 * One settings row: icon tile, title, optional subtitle and value, and a
 * chevron, switch or spinner. 44pt minimum touch target.
 */
export function SettingsRow({
  icon,
  tone = 'blue',
  title,
  subtitle,
  value,
  onPress,
  chevron = !!onPress,
  destructive,
  loading,
  toggle,
  accessibilityHint,
  external,
}: {
  /** Leave out for plain detail rows (use `inset={16}` on the group). */
  icon?: IconName;
  tone?: RowTone;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  loading?: boolean;
  /** Renders a switch instead of a chevron. */
  toggle?: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean };
  accessibilityHint?: string;
  /** Opens outside the app (link, mail, store): shows an arrow instead of a chevron. */
  external?: boolean;
}) {
  const { c } = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingVertical: space.sm + 2, paddingHorizontal: space.lg }}>
      {icon ? (
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: 8,
          backgroundColor: destructive ? TONES.red : TONES[tone],
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={17} color="#FFFFFF" />
      </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" color={destructive ? c.error : undefined} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" muted numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="callout" muted numberOfLines={1} style={{ maxWidth: '40%' }}>
          {value}
        </Text>
      ) : null}
      {loading ? (
        <ActivityIndicator color={c.textSecondary} />
      ) : toggle ? (
        <Switch
          value={toggle.value}
          disabled={toggle.disabled}
          onValueChange={(v) => {
            tap();
            toggle.onChange(v);
          }}
          trackColor={{ true: c.success }}
          accessibilityLabel={title}
        />
      ) : external ? (
        <Ionicons name="open-outline" size={17} color={c.textSecondary} />
      ) : chevron ? (
        <Ionicons name="chevron-forward" size={18} color={c.textSecondary} />
      ) : null}
    </View>
  );
  if (!onPress || toggle) return body;
  return (
    <Pressable
      accessibilityRole={external ? 'link' : 'button'}
      accessibilityLabel={[title, value, subtitle].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ busy: !!loading, disabled: !!loading }}
      disabled={loading}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({ backgroundColor: pressed ? c.surface : 'transparent' })}
    >
      {body}
    </Pressable>
  );
}
