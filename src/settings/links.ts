import { router } from 'expo-router';
import { Linking } from 'react-native';

import type { LegalDocKind } from '../legal/legal';

/**
 * Support and legal links. They come from the build's environment. The Terms
 * and Privacy Policy are always available: the hosted page when its URL is
 * set, otherwise the same text built into the app. The support row is hidden
 * without an email.
 */
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || null;
export const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || null;
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || null;

export function supportMailto(email: string, version: string, platform: string): string {
  const subject = encodeURIComponent('Renewly support');
  const body = encodeURIComponent(`\n\n—\nRenewly ${version} · ${platform}`);
  return `mailto:${email}?subject=${subject}&body=${body}`;
}

/** Opens the Terms of Use or Privacy Policy: the hosted page if there is one, else the in-app copy. */
export function openLegal(kind: LegalDocKind): Promise<void> {
  const url = kind === 'terms' ? TERMS_URL : PRIVACY_URL;
  if (url) return Linking.openURL(url);
  router.push({ pathname: '/legal/[doc]', params: { doc: kind } });
  return Promise.resolve();
}
