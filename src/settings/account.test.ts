import { describe, expect, it, jest } from '@jest/globals';

import { avatarOf, providersOf } from './account';

jest.mock('../sync/supabase', () => ({ supabase: null }));

describe('account details', () => {
  it('lists linked sign-in methods in a stable order', () => {
    expect(providersOf([{ provider: 'google' }, { provider: 'apple' }])).toEqual(['apple', 'google']);
    expect(providersOf([], { app_metadata: { providers: ['email'] } } as never)).toEqual(['email']);
    expect(providersOf(undefined)).toEqual([]);
  });

  it('uses only https profile pictures', () => {
    expect(avatarOf({ user_metadata: { avatar_url: 'https://lh3.googleusercontent.com/a/x' } })).toBe('https://lh3.googleusercontent.com/a/x');
    expect(avatarOf({ user_metadata: { picture: 'javascript:alert(1)' } })).toBeNull();
    expect(avatarOf({ user_metadata: {} })).toBeNull();
  });
});
