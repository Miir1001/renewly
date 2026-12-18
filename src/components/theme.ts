import { useColorScheme } from 'react-native';

import { useAppearance } from '../state/store';

const light = {
  background: '#FFFFFF',
  surface: '#F5F6F8',
  card: '#FFFFFF',
  border: '#E6E8EC',
  text: '#17191D',
  textSecondary: '#777F8B',
  accent: '#3478F6',
  accentSoft: '#EAF1FE',
  success: '#26A269',
  successSoft: '#E6F5EE',
  warning: '#E5A33B',
  warningSoft: '#FCF3E3',
  error: '#E05B60',
  errorSoft: '#FCEBEC',
  onAccent: '#FFFFFF',
};

const dark: typeof light = {
  background: '#000000',
  surface: '#0E0F12',
  card: '#17191D',
  border: '#26292F',
  text: '#F5F6F8',
  textSecondary: '#8D95A1',
  accent: '#4A8BFF',
  accentSoft: '#14233F',
  success: '#3DBE82',
  successSoft: '#10291D',
  warning: '#F0B357',
  warningSoft: '#33260F',
  error: '#F0767A',
  errorSoft: '#3A1719',
  onAccent: '#FFFFFF',
};

export type Palette = typeof light;

export const radius = { sm: 10, md: 14, lg: 18, xl: 22 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const type = {
  largeTitle: { fontSize: 32, fontWeight: '700' as const, letterSpacing: -0.5 },
  title: { fontSize: 22, fontWeight: '700' as const, letterSpacing: -0.3 },
  headline: { fontSize: 17, fontWeight: '600' as const },
  body: { fontSize: 16, fontWeight: '400' as const },
  callout: { fontSize: 15, fontWeight: '400' as const },
  subhead: { fontSize: 14, fontWeight: '400' as const },
  footnote: { fontSize: 13, fontWeight: '400' as const },
  caption: { fontSize: 12, fontWeight: '500' as const },
  amountXL: { fontSize: 40, fontWeight: '700' as const, letterSpacing: -1, fontVariant: ['tabular-nums' as const] },
  amount: { fontSize: 17, fontWeight: '600' as const, fontVariant: ['tabular-nums' as const] },
};

export function useTheme() {
  const system = useColorScheme();
  const choice = useAppearance();
  const isDark = choice === 'system' ? system === 'dark' : choice === 'dark';
  return { c: isDark ? dark : light, isDark };
}
