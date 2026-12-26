import { describe, expect, it } from '@jest/globals';

import { legalDoc } from './legal';

describe('legalDoc', () => {
  it('fills in the support email', () => {
    const doc = legalDoc('privacy', 'help@renewly.example');
    const text = JSON.stringify(doc);
    expect(text).toContain('email help@renewly.example');
    expect(text).not.toContain('{contact}');
  });

  it('points to the App Store page without an email', () => {
    expect(JSON.stringify(legalDoc('terms', null))).toContain('Support link on Renewly’s App Store page');
  });

  it('covers what Apple requires for auto-renewing subscriptions', () => {
    const terms = JSON.stringify(legalDoc('terms', null));
    for (const words of ['renews automatically', '24 hours', 'Settings → Apple ID → Subscriptions', 'stdeula']) expect(terms).toContain(words);
    const privacy = JSON.stringify(legalDoc('privacy', null));
    for (const words of ['Delete Account', 'Anthropic', 'RevenueCat', 'Supabase', 'don’t sell'.replace('’', "'")]) expect(privacy).toContain(words);
  });
});
