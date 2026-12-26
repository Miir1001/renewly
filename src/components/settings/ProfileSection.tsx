import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Image, Pressable, View } from 'react-native';

import { space, useTheme } from '../theme';
import { Badge, Card, tap, Text } from '../ui';

/** The card at the top of Settings: picture or initials, name, email, plan, and a way to edit. */
export function ProfileSection({
  name,
  email,
  avatarUrl,
  pro,
  planLabel,
  editLabel,
  onEdit,
}: {
  name: string;
  email: string;
  avatarUrl: string | null;
  pro: boolean;
  planLabel: string;
  editLabel: string;
  onEdit: () => void;
}) {
  const { c } = useTheme();
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <Card padded={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${email}, ${planLabel}. ${editLabel}`}
        onPress={() => {
          tap();
          onEdit();
        }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          padding: space.lg,
          backgroundColor: pressed ? c.surface : 'transparent',
        })}
      >
        {avatarUrl && !imageFailed ? (
          <Image
            source={{ uri: avatarUrl }}
            onError={() => setImageFailed(true)}
            style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: c.surface }}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text variant="title" color="#FFFFFF">
              {initials(name)}
            </Text>
          </View>
        )}
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>
              {name}
            </Text>
            <Badge label={planLabel.toUpperCase()} tone={pro ? 'success' : 'neutral'} />
          </View>
          <Text variant="subhead" muted numberOfLines={2}>
            {email}
          </Text>
          <Text variant="footnote" color={c.accent}>
            {editLabel}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.textSecondary} />
      </Pressable>
    </Card>
  );
}

export function initials(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0]!.toUpperCase())
    .join('');
  return letters || '?';
}
