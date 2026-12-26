import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { View } from 'react-native';

import { radius, space, useTheme } from '../theme';
import { Button, Text, type IconName } from '../ui';

/** A short message about the state of a setting: info, success, warning or error, with an optional action. */
export function Notice({
  tone = 'info',
  icon,
  title,
  body,
  action,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error';
  icon?: IconName;
  title: string;
  body?: string;
  action?: { title: string; onPress: () => void; disabled?: boolean };
}) {
  const { c } = useTheme();
  const [bg, fg] = {
    info: [c.accentSoft, c.accent],
    success: [c.successSoft, c.success],
    warning: [c.warningSoft, c.warning],
    error: [c.errorSoft, c.error],
  }[tone];
  const glyph: IconName =
    icon ?? (tone === 'success' ? 'checkmark-circle' : tone === 'warning' ? 'alert-circle' : tone === 'error' ? 'close-circle' : 'information-circle');
  return (
    <View
      accessibilityRole={tone === 'error' || tone === 'warning' ? 'alert' : undefined}
      style={{ backgroundColor: bg, borderRadius: radius.lg, padding: space.lg, gap: space.sm }}
    >
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
        <Ionicons name={glyph} size={20} color={fg} style={{ marginTop: 1 }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{title}</Text>
          {body ? <Text variant="subhead">{body}</Text> : null}
        </View>
      </View>
      {action ? <Button title={action.title} kind="secondary" onPress={action.onPress} disabled={action.disabled} /> : null}
    </View>
  );
}
