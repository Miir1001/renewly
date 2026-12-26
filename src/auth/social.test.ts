import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Platform, TurboModuleRegistry } from 'react-native';

import {
  appleDisplayName,
  forgetGmailToken,
  getGmailAccessToken,
  GMAIL_READONLY,
  isAppleSignInAvailable,
  isGmailImportAvailable,
  isGoogleSignInAvailable,
  revokeAppleSignIn,
  signInWithApple,
  signInWithGoogle,
  signOutOfProviders,
  usesAppleSignIn,
} from './social';

const mockAuth = {
  signInWithOAuth: jest.fn<(c: unknown) => Promise<{ error: unknown }>>(),
  signInWithIdToken: jest.fn<(c: unknown) => Promise<{ error: unknown }>>(),
  updateUser: jest.fn<(u: unknown) => Promise<unknown>>(),
};
const mockInvoke = jest.fn<(name: string, opts: unknown) => Promise<{ error: unknown }>>();
jest.mock('../sync/supabase', () => ({
  get supabase() {
    return { auth: mockAuth, functions: { invoke: mockInvoke } };
  },
}));

const mockApple = {
  isAvailableAsync: jest.fn<() => Promise<boolean>>(),
  signInAsync: jest.fn<(o: unknown) => Promise<unknown>>(),
};
jest.mock('expo-apple-authentication', () => ({
  get isAvailableAsync() {
    return mockApple.isAvailableAsync;
  },
  get signInAsync() {
    return mockApple.signInAsync;
  },
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => 'raw-nonce',
  digestStringAsync: async (_alg: unknown, v: string) => `sha256(${v})`,
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));

const statusCodes = { SIGN_IN_CANCELLED: 'CANCELLED', IN_PROGRESS: 'IN_PROGRESS', PLAY_SERVICES_NOT_AVAILABLE: 'NO_PLAY' };
const mockGoogle = {
  configure: jest.fn(),
  getCurrentUser: jest.fn<() => unknown>(),
  hasPreviousSignIn: jest.fn<() => boolean>(),
  signInSilently: jest.fn<() => Promise<unknown>>(),
  addScopes: jest.fn<(o: unknown) => Promise<unknown>>(),
  getTokens: jest.fn<() => Promise<{ accessToken: string; idToken: string }>>(),
  clearCachedAccessToken: jest.fn<(t: string) => Promise<null>>(),
  hasPlayServices: jest.fn<(o: unknown) => Promise<boolean>>(),
  signIn: jest.fn<() => Promise<unknown>>(),
  signOut: jest.fn<() => Promise<null>>(),
};
jest.mock('@react-native-google-signin/google-signin', () => ({
  get GoogleSignin() {
    return mockGoogle;
  },
  statusCodes: { SIGN_IN_CANCELLED: 'CANCELLED', IN_PROGRESS: 'IN_PROGRESS', PLAY_SERVICES_NOT_AVAILABLE: 'NO_PLAY' },
  isSuccessResponse: (r: { type: string }) => r.type === 'success',
  isErrorWithCode: (e: unknown) => typeof e === 'object' && e !== null && 'code' in e,
}));

function codeError(code: string) {
  return Object.assign(new Error(code), { code });
}

let googleLinked = true;

beforeEach(() => {
  jest.clearAllMocks();
  googleLinked = true;
  jest.spyOn(TurboModuleRegistry, 'get').mockImplementation(((name: string) => (name === 'RNGoogleSignin' && googleLinked ? {} : null)) as never);
  jest.replaceProperty(Platform, 'OS', 'ios');
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web.apps.googleusercontent.com';
  process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = 'ios.apps.googleusercontent.com';
  mockAuth.signInWithIdToken.mockResolvedValue({ error: null });
  mockAuth.updateUser.mockResolvedValue({ error: null });
  mockInvoke.mockResolvedValue({ error: null });
  mockGoogle.signOut.mockResolvedValue(null);
  mockGoogle.hasPlayServices.mockResolvedValue(true);
});

afterEach(() => {
  jest.restoreAllMocks();
  delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
});

describe('appleDisplayName', () => {
  it('joins the parts Apple shares', () => {
    expect(appleDisplayName({ givenName: 'Ada', familyName: 'Lovelace', middleName: null, namePrefix: null, nameSuffix: null, nickname: null })).toBe('Ada Lovelace');
    expect(appleDisplayName({ givenName: ' Ada ', familyName: null, middleName: null, namePrefix: null, nameSuffix: null, nickname: null })).toBe('Ada');
  });
  it('is undefined when Apple shares nothing (every sign-in after the first)', () => {
    expect(appleDisplayName(null)).toBeUndefined();
    expect(appleDisplayName({ givenName: null, familyName: null, middleName: null, namePrefix: null, nameSuffix: null, nickname: null })).toBeUndefined();
  });
});

describe('usesAppleSignIn', () => {
  const session = (app_metadata: object) => ({ user: { app_metadata } }) as never;
  it('spots Apple as the sign-up or a linked provider', () => {
    expect(usesAppleSignIn(session({ provider: 'apple' }))).toBe(true);
    expect(usesAppleSignIn(session({ provider: 'email', providers: ['email', 'apple'] }))).toBe(true);
    expect(usesAppleSignIn(session({ provider: 'google', providers: ['google'] }))).toBe(false);
    expect(usesAppleSignIn(null)).toBe(false);
  });
});

describe('availability', () => {
  it('offers Apple only on iOS devices that support it', async () => {
    mockApple.isAvailableAsync.mockResolvedValue(true);
    expect(await isAppleSignInAvailable()).toBe(true);
    jest.replaceProperty(Platform, 'OS', 'android');
    expect(await isAppleSignInAvailable()).toBe(false);
  });

  it('offers Google when it is configured and linked into the build', () => {
    expect(isGoogleSignInAvailable()).toBe(true);
    jest.replaceProperty(Platform, 'OS', 'android');
    delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    expect(isGoogleSignInAvailable()).toBe(true);
  });

  it('hides Google without client ids and in Expo Go', () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    expect(isGoogleSignInAvailable()).toBe(false); // iOS needs its own client id
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = 'ios.apps.googleusercontent.com';
    googleLinked = false;
    expect(isGoogleSignInAvailable()).toBe(false); // Expo Go: no native module
    googleLinked = true;
    jest.replaceProperty(Platform, 'OS', 'android');
    delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    expect(isGoogleSignInAvailable()).toBe(false);
  });
});

describe('signInWithApple', () => {
  it('sends Apple the hashed nonce and Supabase the raw one', async () => {
    mockApple.signInAsync.mockResolvedValue({
      identityToken: 'apple-jwt',
      fullName: { givenName: 'Ada', familyName: 'Lovelace' },
    });
    await expect(signInWithApple()).resolves.toEqual({ status: 'signed-in', name: 'Ada Lovelace' });
    expect(mockApple.signInAsync).toHaveBeenCalledWith(expect.objectContaining({ nonce: 'sha256(raw-nonce)' }));
    expect(mockAuth.signInWithIdToken).toHaveBeenCalledWith({ provider: 'apple', token: 'apple-jwt', nonce: 'raw-nonce' });
    expect(mockAuth.updateUser).toHaveBeenCalledWith({ data: { full_name: 'Ada Lovelace' } });
  });

  it('skips the name update when Apple shares no name', async () => {
    mockApple.signInAsync.mockResolvedValue({ identityToken: 'apple-jwt', fullName: null });
    await expect(signInWithApple()).resolves.toEqual({ status: 'signed-in', name: undefined });
    expect(mockAuth.updateUser).not.toHaveBeenCalled();
  });

  it('treats closing the sheet as a cancel, not an error', async () => {
    mockApple.signInAsync.mockRejectedValue(codeError('ERR_REQUEST_CANCELED'));
    await expect(signInWithApple()).resolves.toEqual({ status: 'cancelled' });
    expect(mockAuth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('passes on Supabase errors', async () => {
    mockApple.signInAsync.mockResolvedValue({ identityToken: 'apple-jwt', fullName: null });
    mockAuth.signInWithIdToken.mockResolvedValue({ error: new Error('Provider is not enabled') });
    await expect(signInWithApple()).rejects.toThrow('Provider is not enabled');
  });
});

describe('signInWithGoogle', () => {
  const success = (idToken: string | null) => ({ type: 'success', data: { idToken, user: { name: 'Grace Hopper' } } });

  it('hands the ID token to Supabase', async () => {
    mockGoogle.signIn.mockResolvedValue(success('google-jwt'));
    await expect(signInWithGoogle()).resolves.toEqual({ status: 'signed-in', name: 'Grace Hopper' });
    expect(mockGoogle.configure).toHaveBeenCalledWith({ webClientId: 'web.apps.googleusercontent.com', iosClientId: 'ios.apps.googleusercontent.com' });
    expect(mockGoogle.hasPlayServices).not.toHaveBeenCalled();
    expect(mockAuth.signInWithIdToken).toHaveBeenCalledWith({ provider: 'google', token: 'google-jwt' });
  });

  it('checks for Play services on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockGoogle.signIn.mockResolvedValue(success('google-jwt'));
    await signInWithGoogle();
    expect(mockGoogle.hasPlayServices).toHaveBeenCalled();
    mockGoogle.hasPlayServices.mockRejectedValue(codeError(statusCodes.PLAY_SERVICES_NOT_AVAILABLE));
    await expect(signInWithGoogle()).rejects.toThrow('Google Play services');
  });

  it('treats a cancelled sheet or a sign-in already in progress as a cancel', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'cancelled', data: null });
    await expect(signInWithGoogle()).resolves.toEqual({ status: 'cancelled' });
    mockGoogle.signIn.mockRejectedValue(codeError(statusCodes.IN_PROGRESS));
    await expect(signInWithGoogle()).resolves.toEqual({ status: 'cancelled' });
    expect(mockAuth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('fails clearly without an ID token or the native module', async () => {
    mockGoogle.signIn.mockResolvedValue(success(null));
    await expect(signInWithGoogle()).rejects.toThrow('sign-in token');
    googleLinked = false;
    await expect(signInWithGoogle()).rejects.toThrow('isn’t available');
  });
});

describe('signOutOfProviders', () => {
  it('signs out of Google when it is linked, and never throws', async () => {
    mockGoogle.signOut.mockRejectedValue(new Error('not signed in'));
    await expect(signOutOfProviders()).resolves.toBeUndefined();
    expect(mockGoogle.signOut).toHaveBeenCalled();
    googleLinked = false;
    mockGoogle.signOut.mockClear();
    await signOutOfProviders();
    expect(mockGoogle.signOut).not.toHaveBeenCalled();
  });
});

describe('revokeAppleSignIn', () => {
  it('gets a fresh authorization code and has the server revoke it', async () => {
    mockApple.signInAsync.mockResolvedValue({ authorizationCode: 'auth-code' });
    await expect(revokeAppleSignIn()).resolves.toBe(true);
    expect(mockInvoke).toHaveBeenCalledWith('apple-revoke', { body: { code: 'auth-code' } });
  });

  it('reports a cancel so deletion can stop', async () => {
    mockApple.signInAsync.mockRejectedValue(codeError('ERR_REQUEST_CANCELED'));
    await expect(revokeAppleSignIn()).resolves.toBe(false);
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('passes on server errors', async () => {
    mockApple.signInAsync.mockResolvedValue({ authorizationCode: 'auth-code' });
    mockInvoke.mockResolvedValue({ error: new Error('Apple refused') });
    await expect(revokeAppleSignIn()).rejects.toThrow('Apple refused');
  });

  it('does nothing off iOS', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await expect(revokeAppleSignIn()).resolves.toBe(true);
    expect(mockApple.signInAsync).not.toHaveBeenCalled();
  });
});

describe('web sign-in', () => {
  const store = new Map<string, string>();
  const replaceState = jest.fn();
  function fakeWindow(href: string) {
    const url = new URL(href);
    (globalThis as { window?: unknown }).window = {
      location: { href, origin: url.origin, pathname: url.pathname },
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
      history: { state: null, replaceState },
    };
  }
  beforeEach(() => {
    store.clear();
    jest.replaceProperty(Platform, 'OS', 'web');
    process.env.EXPO_PUBLIC_APPLE_SERVICES_ID = 'app.renewly.web';
    mockAuth.signInWithOAuth.mockResolvedValue({ error: null });
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
    delete process.env.EXPO_PUBLIC_APPLE_SERVICES_ID;
  });

  it('offers Google with the web client id, and Apple once its Services ID is set', async () => {
    fakeWindow('https://renewly.app/account');
    expect(isGoogleSignInAvailable()).toBe(true);
    expect(await isAppleSignInAvailable()).toBe(true);
    delete process.env.EXPO_PUBLIC_APPLE_SERVICES_ID;
    delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    expect(isGoogleSignInAvailable()).toBe(false);
    expect(await isAppleSignInAvailable()).toBe(false);
  });

  it('redirects to the provider and back to the same page', async () => {
    fakeWindow('https://renewly.app/onboarding');
    expect(await signInWithGoogle()).toEqual({ status: 'redirecting' });
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: 'https://renewly.app/onboarding' } });
    expect(await signInWithApple()).toEqual({ status: 'redirecting' });
    expect(mockAuth.signInWithOAuth).toHaveBeenLastCalledWith({ provider: 'apple', options: { redirectTo: 'https://renewly.app/onboarding' } });
    expect(store.get('renewly/oauth-return')).toBe('/onboarding');
    expect(mockAuth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('forgets the return page when the redirect can\u2019t start', async () => {
    fakeWindow('https://renewly.app/account');
    mockAuth.signInWithOAuth.mockResolvedValue({ error: new Error('Provider is not enabled') });
    await expect(signInWithGoogle()).rejects.toThrow('Provider is not enabled');
    expect(store.has('renewly/oauth-return')).toBe(false);
  });

  it('reads the return once, with the provider\u2019s error, and cleans the address bar', () => {
    jest.isolateModules(() => {
      fakeWindow('https://renewly.app/onboarding?error=access_denied&error_description=User+cancelled');
      store.set('renewly/oauth-return', '/onboarding');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      jest.replaceProperty((require('react-native') as typeof import('react-native')).Platform, 'OS', 'web');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { webSignInReturn } = require('./social') as typeof import('./social');
      expect(webSignInReturn()).toEqual({ path: '/onboarding', error: 'Sign-in didn\u2019t finish: User cancelled' });
      expect(store.has('renewly/oauth-return')).toBe(false);
      expect(replaceState).toHaveBeenCalledWith(null, '', 'https://renewly.app/onboarding');
      expect(webSignInReturn()?.path).toBe('/onboarding');
    });
    jest.isolateModules(() => {
      fakeWindow('https://renewly.app/');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      jest.replaceProperty((require('react-native') as typeof import('react-native')).Platform, 'OS', 'web');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { webSignInReturn } = require('./social') as typeof import('./social');
      expect(webSignInReturn()).toBeNull();
    });
  });
});

describe('Gmail access', () => {
  const user = (scopes: string[]) => ({ user: { name: 'Grace' }, scopes, idToken: 'x' });

  beforeEach(() => {
    mockGoogle.getCurrentUser.mockReturnValue(null);
    mockGoogle.hasPreviousSignIn.mockReturnValue(false);
    mockGoogle.getTokens.mockResolvedValue({ accessToken: 'gmail-token', idToken: 'x' });
    mockGoogle.clearCachedAccessToken.mockResolvedValue(null);
  });

  it('is offered in the phone apps whenever Google is set up, even without cloud sync', () => {
    expect(isGmailImportAvailable()).toBe(true);
    googleLinked = false;
    expect(isGmailImportAvailable()).toBe(false);
    googleLinked = true;
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(isGmailImportAvailable()).toBe(false);
  });

  it('signs in to Google, asks for read-only Gmail, and returns the token', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: user(['email']) });
    mockGoogle.addScopes.mockResolvedValue({ type: 'success', data: user(['email', GMAIL_READONLY]) });
    await expect(getGmailAccessToken()).resolves.toBe('gmail-token');
    expect(mockGoogle.addScopes).toHaveBeenCalledWith({ scopes: [GMAIL_READONLY] });
    expect(mockAuth.signInWithIdToken).not.toHaveBeenCalled(); // not a Renewly sign-in
  });

  it('reuses an existing Google sign-in that already has the permission', async () => {
    mockGoogle.hasPreviousSignIn.mockReturnValue(true);
    mockGoogle.signInSilently.mockResolvedValue({ type: 'success', data: user(['email', GMAIL_READONLY]) });
    await expect(getGmailAccessToken()).resolves.toBe('gmail-token');
    expect(mockGoogle.signIn).not.toHaveBeenCalled();
    expect(mockGoogle.addScopes).not.toHaveBeenCalled();
  });

  it('returns null when the user cancels or declines the permission', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'cancelled', data: null });
    await expect(getGmailAccessToken()).resolves.toBeNull();
    mockGoogle.getCurrentUser.mockReturnValue(user(['email']));
    mockGoogle.addScopes.mockResolvedValue({ type: 'success', data: user(['email']) }); // unticked the box
    await expect(getGmailAccessToken()).resolves.toBeNull();
    mockGoogle.addScopes.mockRejectedValue(codeError(statusCodes.SIGN_IN_CANCELLED));
    await expect(getGmailAccessToken()).resolves.toBeNull();
    expect(mockGoogle.getTokens).not.toHaveBeenCalled();
  });

  it('forgets the token afterwards', async () => {
    await forgetGmailToken('gmail-token');
    expect(mockGoogle.clearCachedAccessToken).toHaveBeenCalledWith('gmail-token');
  });
});
