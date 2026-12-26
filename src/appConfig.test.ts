import { describe, expect, it } from '@jest/globals';

import { appId, freeSigning, googleIosUrlScheme } from '../app.config';

describe('appId', () => {
  it('takes a reverse-domain id and refuses anything else', () => {
    expect(appId(undefined)).toBeUndefined();
    expect(appId(' com.yourname.renewly ')).toBe('com.yourname.renewly');
    expect(() => appId('renewly')).toThrow('RENEWLY_APP_ID');
    expect(() => appId('com.your-name.renewly')).toThrow('RENEWLY_APP_ID');
  });
});

describe('googleIosUrlScheme', () => {
  it('reverses the iOS client id', () => {
    expect(googleIosUrlScheme('123-abc.apps.googleusercontent.com')).toBe('com.googleusercontent.apps.123-abc');
  });
});

describe('freeSigning', () => {
  it('is on only when asked for', () => {
    expect(freeSigning('1')).toBe(true);
    expect(freeSigning('true')).toBe(true);
    expect(freeSigning(undefined)).toBe(false);
    expect(freeSigning('')).toBe(false);
    expect(freeSigning('0')).toBe(false);
  });
});
