import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform, TurboModuleRegistry } from 'react-native';

import { supabase } from '../sync/supabase';

/**
 * Sign in with Apple and Google. On iOS and Android both use the platform's
 * native sheet, then hand the provider's ID token to Supabase
 * (`signInWithIdToken`), so no browser redirect or deep link is involved.
 * On the web they go through Supabase's OAuth redirect and come back to the
 * page they started from. Either way, a new user gets a new account (sign-up
 * and sign-in are the same step). The email code in AccountForm stays
 * available everywhere.
 */

/** Read when called (Expo inlines these at build time either way). */
function googleClientIds() {
  return { webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID };
}

/** Set once Sign in with Apple for the web is configured in Supabase (Apple Services ID, key and secret). */
function appleServicesId() {
  return process.env.EXPO_PUBLIC_APPLE_SERVICES_ID;
}

function isWeb() {
  return Platform.OS === 'web' && typeof window !== 'undefined';
}

export type SocialResult = { status: 'signed-in'; name?: string } | { status: 'cancelled' } | { status: 'redirecting' };

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

/**
 * Google's native module throws as soon as it's imported if it isn't linked
 * (Expo Go, web), so load it only after checking it's there.
 */
function google(): GoogleModule | null {
  // react-native-web has no TurboModuleRegistry at all.
  if (Platform.OS === 'web' || TurboModuleRegistry?.get?.('RNGoogleSignin') == null) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@react-native-google-signin/google-signin') as GoogleModule;
}

/** Whether this build can offer "Continue with Google". */
export function isGoogleSignInAvailable() {
  const { webClientId, iosClientId } = googleClientIds();
  if (!supabase || !webClientId) return false;
  if (isWeb()) return true;
  // iOS also needs its own client id (and the URL scheme the config plugin adds from it).
  if (Platform.OS === 'ios' && !iosClientId) return false;
  return googleNativeReady();
}

/** Whether Google's native sign-in is set up in this build (iOS and Android only). */
function googleNativeReady() {
  const { webClientId, iosClientId } = googleClientIds();
  if (!webClientId) return false;
  if (Platform.OS === 'ios' && !iosClientId) return false;
  return (Platform.OS === 'ios' || Platform.OS === 'android') && google() !== null;
}

/** Whether this build can import receipts from Gmail (the iPhone and Android apps). Works without cloud sync. */
export function isGmailImportAvailable() {
  return googleNativeReady();
}

export const GMAIL_READONLY = 'https://www.googleapis.com/auth/gmail.readonly';

/**
 * A short-lived token to read the user's Gmail, asking Google for read-only
 * access if this app doesn't have it yet. Returns null if the user cancels.
 * The token is never stored by Renewly: forget it with `forgetGmailToken`.
 */
export async function getGmailAccessToken(): Promise<string | null> {
  const g = google();
  if (!g) throw new Error('Gmail import needs the Renewly app for iPhone or Android.');
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = g;
  GoogleSignin.configure(googleClientIds());
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    let user = GoogleSignin.getCurrentUser();
    if (!user && GoogleSignin.hasPreviousSignIn()) {
      const silent = await GoogleSignin.signInSilently();
      user = silent.type === 'success' ? silent.data : null;
    }
    if (!user) {
      const res = await GoogleSignin.signIn();
      if (!isSuccessResponse(res)) return null;
      user = res.data;
    }
    if (!user.scopes.includes(GMAIL_READONLY)) {
      const res = await GoogleSignin.addScopes({ scopes: [GMAIL_READONLY] });
      if (!res || !isSuccessResponse(res) || !res.data.scopes.includes(GMAIL_READONLY)) return null;
    }
    return (await GoogleSignin.getTokens()).accessToken;
  } catch (e) {
    if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS)) return null;
    throw e;
  }
}

/** Drops the cached token, so the next import asks Google for a fresh one. */
export async function forgetGmailToken(token: string) {
  await google()
    ?.GoogleSignin.clearCachedAccessToken(token)
    .catch(() => undefined);
}

/** Whether this device can offer Sign in with Apple (iOS 13+). */
export async function isAppleSignInAvailable(): Promise<boolean> {
  if (!supabase) return false;
  if (isWeb()) return !!appleServicesId();
  if (Platform.OS !== 'ios') return false;
  // A free-signing build (RENEWLY_FREE_SIGNING) has no Sign in with Apple capability.
  if (Constants.expoConfig?.ios?.usesAppleSignIn === false) return false;
  return AppleAuthentication.isAvailableAsync().catch(() => false);
}

/** "Ada Lovelace" from Apple's name parts. Apple shares the name only on the first sign-in. */
export function appleDisplayName(name: AppleAuthentication.AppleAuthenticationFullName | null | undefined): string | undefined {
  const joined = [name?.givenName, name?.familyName]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(' ');
  return joined || name?.nickname?.trim() || undefined;
}

function isAppleCancel(e: unknown) {
  return (e as { code?: string } | null)?.code === 'ERR_REQUEST_CANCELED';
}

/** Where the web sign-in started, so the app can return the user to the same step after the redirect. */
const RETURN_KEY = 'renewly/oauth-return';

async function signInWithRedirect(provider: 'google' | 'apple'): Promise<SocialResult> {
  if (!supabase) throw new Error('Cloud sync isn’t set up in this build.');
  const here = `${window.location.origin}${window.location.pathname}`;
  window.sessionStorage.setItem(RETURN_KEY, window.location.pathname);
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: here } });
  if (error) {
    window.sessionStorage.removeItem(RETURN_KEY);
    throw error;
  }
  // The browser is now leaving for Google or Apple.
  return { status: 'redirecting' };
}

/**
 * After returning from a web sign-in: the path it started on, and any error
 * the provider sent back (removed from the address bar). Null when this page
 * load isn't a return from sign-in. Read once per page load, then remembered.
 */
export function webSignInReturn(): WebReturn | null {
  if (returned === undefined) returned = readWebReturn();
  return returned;
}

type WebReturn = { path: string; error?: string };
let returned: WebReturn | null | undefined;

function readWebReturn(): WebReturn | null {
  if (!isWeb()) return null;
  const path = window.sessionStorage.getItem(RETURN_KEY);
  if (!path) return null;
  window.sessionStorage.removeItem(RETURN_KEY);
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const raw = url.searchParams.get('error_description') ?? hash.get('error_description') ?? url.searchParams.get('error') ?? hash.get('error');
  if (raw) {
    for (const k of ['error', 'error_code', 'error_description']) url.searchParams.delete(k);
    url.hash = '';
    window.history.replaceState(window.history.state, '', url.toString());
  }
  return { path, error: raw ? `Sign-in didn’t finish: ${raw.replace(/\+/g, ' ')}` : undefined };
}

export async function signInWithApple(): Promise<SocialResult> {
  if (isWeb()) return signInWithRedirect('apple');
  if (!supabase) throw new Error('Cloud sync isn’t set up in this build.');
  // Apple gets the SHA-256 of a one-time value and puts it in the token;
  // Supabase gets the value itself and checks they match, so a stolen token
  // can't be replayed.
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
  } catch (e) {
    if (isAppleCancel(e)) return { status: 'cancelled' };
    throw e;
  }
  if (!credential.identityToken) throw new Error('Apple didn’t return a sign-in token. Please try again.');
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
  if (error) throw error;

  const name = appleDisplayName(credential.fullName);
  // Apple's token never contains the name, so keep it on the account.
  if (name) await supabase.auth.updateUser({ data: { full_name: name } }).catch(() => undefined);
  return { status: 'signed-in', name };
}

export async function signInWithGoogle(): Promise<SocialResult> {
  if (isWeb()) return signInWithRedirect('google');
  if (!supabase) throw new Error('Cloud sync isn’t set up in this build.');
  const g = google();
  if (!g) throw new Error('Google sign-in isn’t available in this build.');
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = g;
  // The web client id makes Google issue an ID token for Supabase to verify.
  GoogleSignin.configure(googleClientIds());
  let idToken: string | null;
  let name: string | undefined;
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) return { status: 'cancelled' };
    idToken = res.data.idToken;
    name = res.data.user.name ?? undefined;
  } catch (e) {
    if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS)) {
      return { status: 'cancelled' };
    }
    if (isErrorWithCode(e) && e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new Error('Google sign-in needs Google Play services on this device. Use your email instead.');
    }
    throw e;
  }
  if (!idToken) throw new Error('Google didn’t return a sign-in token. Please try again.');
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
  if (error) throw error;
  return { status: 'signed-in', name };
}

/** Forget the Google account on this device, so the next sign-in shows the account picker. */
export async function signOutOfProviders() {
  await google()?.GoogleSignin.signOut().catch(() => undefined);
}

/** Whether the account has Sign in with Apple linked (and so needs revoking on deletion). */
export function usesAppleSignIn(session: Pick<Session, 'user'> | null | undefined): boolean {
  const meta = session?.user.app_metadata;
  return meta?.provider === 'apple' || (Array.isArray(meta?.providers) && meta.providers.includes('apple'));
}

/**
 * Apple requires apps to revoke the user's Sign in with Apple tokens when they
 * delete their account. That needs a fresh authorization code, so Apple asks
 * the user to confirm (Face ID or passcode); the `apple-revoke` Edge Function
 * then revokes it with Apple. Returns false if the user cancelled.
 */
export async function revokeAppleSignIn(): Promise<boolean> {
  if (!supabase || Platform.OS !== 'ios') return true;
  let code: string | null;
  try {
    code = (await AppleAuthentication.signInAsync({ requestedScopes: [] })).authorizationCode;
  } catch (e) {
    if (isAppleCancel(e)) return false;
    throw e;
  }
  if (!code) throw new Error('Apple didn’t return an authorization code.');
  const { error } = await supabase.functions.invoke('apple-revoke', { body: { code } });
  if (error) throw error;
  return true;
}
