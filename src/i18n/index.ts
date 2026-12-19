import { useCallback } from 'react';

import { useLanguagePreference } from '../state/store';
import { resolveLanguage, translate, type StringKey } from './translate';

export * from './translate';

/** `t(key, vars)` in the user's language, and that language. */
export function useT() {
  const lang = resolveLanguage(useLanguagePreference());
  const t = useCallback((key: StringKey, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
  return { t, lang };
}
