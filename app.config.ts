import type { ConfigContext, ExpoConfig } from 'expo/config';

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

export default ({ config }: ConfigContext): ExpoConfig => {
  const iosUrlScheme = googleIosUrlScheme(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
  return {
    ...config,
    name: config.name ?? 'Renewly',
    slug: config.slug ?? 'renewly',
    ios: { ...config.ios, usesAppleSignIn: true },
    plugins: [
      ...(config.plugins ?? []),
      'expo-apple-authentication',
      // Android needs no plugin (Google matches the app's signing certificate);
      // iOS needs the URL scheme, so add it once there's an iOS client id.
      ...(iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme }] as [string, object]] : []),
    ],
  };
};
