import React from 'react';
import { View } from 'react-native';

import { space } from '../theme';
import { Card, Divider, Text } from '../ui';

/** A titled, rounded group of settings rows with hairline separators, iOS-style. */
export function SettingsGroup({
  title,
  footer,
  inset = 60,
  children,
}: {
  title?: string;
  footer?: string;
  /** Where separators start: past the icon tile by default. */
  inset?: number;
  children: React.ReactNode;
}) {
  const rows = React.Children.toArray(children).filter(Boolean);
  if (!rows.length) return null;
  return (
    <View style={{ gap: space.sm }}>
      {title ? (
        <Text variant="footnote" muted accessibilityRole="header" style={{ paddingHorizontal: space.lg, textTransform: 'uppercase', letterSpacing: 0.4 }}>
          {title}
        </Text>
      ) : null}
      <Card padded={false}>
        {rows.map((row, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <Divider inset={inset} /> : null}
            {row}
          </React.Fragment>
        ))}
      </Card>
      {footer ? (
        <Text variant="footnote" muted style={{ paddingHorizontal: space.lg }}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}
