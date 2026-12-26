import type { LanguagePreference } from '../lib/types';
import { en, ru, uz, type StringKey } from './strings';

export type Language = 'en' | 'uz' | 'ru';
export type { StringKey };

export const LANGUAGES: { code: Language; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'uz', name: 'Oʻzbekcha' },
  { code: 'ru', name: 'Русский' },
];

const TABLES: Record<Language, Record<StringKey, string>> = { en, uz, ru };

/** The phone's locale, e.g. "ru-RU", or "en" when it can't be read. */
export function deviceLocale(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en';
  } catch {
    return 'en';
  }
}

/** The language to show: the user's choice, or the phone's when supported, else English. */
export function resolveLanguage(pref: LanguagePreference | undefined, locale: string = deviceLocale()): Language {
  if (pref && pref !== 'system') return pref;
  const base = locale.toLowerCase().split(/[-_]/)[0];
  return base === 'uz' || base === 'ru' ? base : 'en';
}

/** A translated string with `{name}` placeholders filled in. Falls back to English. */
export function translate(lang: Language, key: StringKey, vars?: Record<string, string | number>): string {
  const s = TABLES[lang][key] ?? en[key];
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}
