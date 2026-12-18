import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { View } from 'react-native';

import { openPaywall } from '../lib/nav';
import type { RenewlyFeature } from '../pro/features';
import { radius, space, useTheme } from './theme';
import { Badge, Card, Text, type IconName } from './ui';

/** A locked Pro section: says what it would show and opens the paywall for that feature. */
export function ProTeaser({ feature, icon, title, body }: { feature: RenewlyFeature; icon: IconName; title: string; body: string }) {
  const { c } = useTheme();
  return (
    <Card
      onPress={() => openPaywall(feature)}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}. Renewly Pro.`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: radius.md,
          backgroundColor: c.accentSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={20} color={c.accent} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text variant="headline" style={{ flexShrink: 1 }}>
            {title}
          </Text>
          <Badge label="PRO" tone="info" />
        </View>
        <Text variant="footnote" muted>
          {body}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textSecondary} />
    </Card>
  );
}
