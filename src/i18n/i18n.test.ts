import { describe, expect, it } from '@jest/globals';

import { resolveLanguage, translate } from './translate';
import { en, ru, uz } from './strings';

describe('language', () => {
  it('uses the chosen language, else the phone’s when supported, else English', () => {
    expect(resolveLanguage('ru', 'en-US')).toBe('ru');
    expect(resolveLanguage('system', 'uz-Latn-UZ')).toBe('uz');
    expect(resolveLanguage('system', 'ru_RU')).toBe('ru');
    expect(resolveLanguage(undefined, 'de-DE')).toBe('en');
  });

  it('fills placeholders', () => {
    expect(translate('en', 'common.version', { version: '1.2.0' })).toBe('Version 1.2.0');
    expect(translate('ru', 'sync.heldBack', { n: 2 })).toBe('Без резервной копии: 2');
  });

  it('has every string in every language, with the same placeholders', () => {
    const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      for (const table of [uz, ru]) {
        expect(table[key]?.trim()).toBeTruthy();
        expect(holes(table[key])).toBe(holes(en[key]));
      }
    }
  });
});
