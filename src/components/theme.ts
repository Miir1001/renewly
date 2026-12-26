import { useColorScheme } from 'react-native';

import { useAppearance } from '../state/store';

const light = {
  background: '#FFFFFF',
  surface: '#F5F6F8',
  card: '#FFFFFF',
  border: 'rgba(23, 25, 29, 0.08)',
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
  /** Liquid Glass: translucent fill and hairline edge for floating bars and sheets. */
  glassFill: 'rgba(255, 255, 255, 0.74)',
  glassBorder: 'rgba(255, 255, 255, 0.88)',
  glassActive: 'rgba(23, 25, 29, 0.08)',
  /** How strongly a service's colour tints its row. */
  tint: 0.08,
};

const dark: typeof light = {
  background: '#000000',
  surface: '#0B0C0F',
  card: '#16181D',
  border: 'rgba(255, 255, 255, 0.09)',
  text: '#F5F6F8',
  textSecondary: '#98A0AD',
  accent: '#4C8DF6',
  accentSoft: '#14233F',
  success: '#34C77B',
  successSoft: '#10291D',
  warning: '#F0B44C',
  warningSoft: '#33260F',
  error: '#F06A6F',
  errorSoft: '#3A1719',
  onAccent: '#FFFFFF',
  glassFill: 'rgba(28, 30, 36, 0.76)',
  glassBorder: 'rgba(255, 255, 255, 0.16)',
  glassActive: 'rgba(255, 255, 255, 0.14)',
  tint: 0.16,
};

export type Palette = typeof light;

export const radius = { sm: 10, md: 14, lg: 18, xl: 22, sheet: 28, pill: 999 };

/** Room to leave under scrolling content for the floating tab bar. */
export const FLOATING_BAR_SPACE = 104;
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

/** `#RRGGBB` with an alpha, as rgba(); other colour strings are returned as they are. */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  return `rgba(${parseInt(m[1]!, 16)}, ${parseInt(m[2]!, 16)}, ${parseInt(m[3]!, 16)}, ${alpha})`;
}
