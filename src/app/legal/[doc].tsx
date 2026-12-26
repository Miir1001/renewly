import { Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { space } from '../../components/theme';
import { Screen, Text } from '../../components/ui';
import { LEGAL_KINDS, legalDoc, type LegalDocKind } from '../../legal/legal';
import { formatDate } from '../../lib/dates';
import { SUPPORT_EMAIL } from '../../settings/links';

/** The Privacy Policy and Terms of Use, readable in the app (also offline). */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const kind: LegalDocKind = LEGAL_KINDS.includes(doc as LegalDocKind) ? (doc as LegalDocKind) : 'privacy';
  const d = legalDoc(kind, SUPPORT_EMAIL);
  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: d.title }} />
      <Text variant="footnote" muted>
        Last updated {formatDate(d.updated, { day: 'numeric', month: 'long', year: 'numeric' })}
      </Text>
      <Text variant="callout">{d.intro}</Text>
      {d.sections.map((s) => (
        <View key={s.heading} style={{ gap: space.sm }}>
          <Text variant="headline">{s.heading}</Text>
          {s.body.map((p, i) => (
            <Text key={i} variant="callout" muted>
              {p}
            </Text>
          ))}
        </View>
      ))}
    </Screen>
  );
}
