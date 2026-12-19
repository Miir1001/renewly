/** Support and legal links. They come from the build's environment; a row whose link isn't set is hidden. */
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || null;
export const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || null;
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || null;

export function supportMailto(email: string, version: string, platform: string): string {
  const subject = encodeURIComponent('Renewly support');
  const body = encodeURIComponent(`\n\n—\nRenewly ${version} · ${platform}`);
  return `mailto:${email}?subject=${subject}&body=${body}`;
}
