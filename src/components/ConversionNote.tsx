import React from 'react';
import { Linking } from 'react-native';

import { RATES_CREDIT } from '../fx/rates';
import { formatDate, todayISO } from '../lib/dates';
import { isStale, type Rates } from '../lib/fx';
import { useTheme } from './theme';
import { Text } from './ui';

/** "≈ Includes UZS, RUB converted to USD at rates from 19 Dec." with the rates credit. Nothing when nothing was converted. */
export function ConversionNote({ converted, currency, rates }: { converted: string[]; currency: string; rates: Rates | null }) {
  const { c } = useTheme();
  if (!converted.length || !rates) return null;
  const old = isStale(rates, todayISO());
  return (
    <Text variant="footnote" muted>
      ≈ Includes {converted.join(', ')} converted to {currency} at rates from {formatDate(rates.date, { day: 'numeric', month: 'short' })}
      {old ? ' (couldn’t update since; totals may be off)' : ''}.{' '}
      <Text variant="footnote" color={c.accent} onPress={() => Linking.openURL(RATES_CREDIT.url).catch(() => {})} accessibilityRole="link">
        {RATES_CREDIT.label}
      </Text>
    </Text>
  );
}
