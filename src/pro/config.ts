/**
 * Which RevenueCat API key this build uses, if any.
 *
 * - A development or store build on iOS/Android uses that platform's key, so
 *   purchases go through the App Store or Google Play.
 * - Web and Expo Go have no native store. There, only a RevenueCat Test Store
 *   key (starts with "test_") works, and purchases are simulated.
 * - With no usable key, Pro can't be bought in this build.
 */
export function revenueCatKey(opts: {
  os: string;
  /** Whether RevenueCat's native module is linked (false in Expo Go and on web). */
  nativeModule: boolean;
  iosKey?: string;
  androidKey?: string;
  testKey?: string;
}): { key: string; simulated: boolean } | null {
  const test = opts.testKey?.trim() || undefined;
  const nativeStore = opts.nativeModule && (opts.os === 'ios' || opts.os === 'android');
  if (nativeStore) {
    const key = (opts.os === 'ios' ? opts.iosKey : opts.androidKey)?.trim();
    if (key) return { key, simulated: false };
  }
  return test ? { key: test, simulated: true } : null;
}
