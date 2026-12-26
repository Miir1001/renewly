import type { ConfigContext, ExpoConfig } from 'expo/config';
import { type ConfigPlugin, withEntitlementsPlist } from 'expo/config-plugins';

/**
 * Extends app.json with the sign-in settings that depend on environment
 * variables (see README, "Sign in with Apple and Google").
 */

/** The iOS client id reversed, e.g. com.googleusercontent.apps.123-abc, which Google redirects back to. */
export function googleIosUrlScheme(iosClientId: string | undefined): string | undefined {
  const id = iosClientId?.trim();
  if (!id) return undefined;
  const suffix = '.apps.googleusercontent.com';
  if (!id.endsWith(suffix)) throw new Error('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID should end in .apps.googleusercontent.com');
  return `com.googleusercontent.apps.${id.slice(0, -suffix.length)}`;
}

/**
 * The App Store bundle id / Play package. `app.renewly` may belong to someone
 * else: set RENEWLY_APP_ID (e.g. com.yourname.renewly) to one you registered.
 * It's a build setting, not EXPO_PUBLIC_, so it isn't shipped in the app.
 */
export function appId(value: string | undefined): string | undefined {
  const id = value?.trim();
  if (!id) return undefined;
  if (!/^[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(id)) throw new Error('RENEWLY_APP_ID should look like com.yourname.renewly');
  return id;
}

/**
 * RENEWLY_FREE_SIGNING=1 makes a build a free Apple ID can sign in Xcode
 * (a "Personal Team"): those can't use Sign in with Apple or push
 * notifications, so both capabilities are left out. Reminders still work,
 * because they're local notifications. Never for App Store builds.
 */
export function freeSigning(value: string | undefined): boolean {
  return value === '1' || value === 'true';
}

/**
 * Removes the capabilities a free Apple ID can't sign: push (added by
 * expo-notifications; Renewly only schedules local notifications) and Sign
 * in with Apple (Expo adds it whenever expo-apple-authentication is installed).
 */
const withoutPaidCapabilities: ConfigPlugin = (config) =>
  withEntitlementsPlist(config, (c) => {
    delete c.modResults['aps-environment'];
    delete c.modResults['com.apple.developer.applesignin'];
    return c;
  });

export default ({ config }: ConfigContext): ExpoConfig => {
  const iosUrlScheme = googleIosUrlScheme(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
  const id = appId(process.env.RENEWLY_APP_ID);
  const free = freeSigning(process.env.RENEWLY_FREE_SIGNING);
  const result: ExpoConfig = {
    ...config,
    name: config.name ?? 'Renewly',
    slug: config.slug ?? 'renewly',
    ios: {
      ...config.ios,
      ...(id ? { bundleIdentifier: id } : {}),
      usesAppleSignIn: !free,
      // Only standard HTTPS encryption, so App Store Connect doesn't ask about export compliance on every build.
      infoPlist: { ...config.ios?.infoPlist, ITSAppUsesNonExemptEncryption: false },
      // Apple's required-reason APIs that React Native and AsyncStorage use (App Store Connect rejects builds without them).
      // Expo's own modules add theirs. No tracking: Renewly shows no ads and links no data across apps.
      privacyManifests: {
        NSPrivacyTracking: false,
        NSPrivacyTrackingDomains: [],
        NSPrivacyAccessedAPITypes: [
          { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
          { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] },
          { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
          { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1'] },
        ],
      },
    },
    android: { ...config.android, ...(id ? { package: id } : {}) },
    // EAS writes the project id here on `eas init`; it can also come from the environment.
    ...(process.env.EAS_PROJECT_ID ? { extra: { ...config.extra, eas: { projectId: process.env.EAS_PROJECT_ID } } } : {}),
    plugins: [
      ...(config.plugins ?? []),
      ...(free ? [] : ['expo-apple-authentication']),
      // Receipt scanning: the permission prompts iOS shows. No microphone: only photos are taken.
      [
        'expo-image-picker',
        {
          photosPermission: 'Renewly opens your photos so you can pick a receipt or a confirmation screenshot to scan.',
          cameraPermission: 'Renewly uses the camera to photograph a receipt so it can fill in the subscription for you.',
          microphonePermission: false,
        },
      ],
      // Android needs no plugin (Google matches the app's signing certificate);
      // iOS needs the URL scheme, so add it once there's an iOS client id.
      ...(iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme }] as [string, object]] : []),
      // Uploads source maps and debug symbols so crash reports show real file names and lines.
      // Needs SENTRY_ORG, SENTRY_PROJECT and the secret SENTRY_AUTH_TOKEN in EAS; skipped without them.
      ...(process.env.SENTRY_ORG && process.env.SENTRY_PROJECT
        ? [['@sentry/react-native/expo', { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT }] as [string, object]]
        : []),
    ],
  };
  // Applied before the plugins listed above, so its change to the entitlements runs after theirs.
  return free ? withoutPaidCapabilities(result) : result;
};
