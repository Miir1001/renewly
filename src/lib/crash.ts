import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';
import type React from 'react';
import { Platform } from 'react-native';

/**
 * Crash reporting with Sentry. Off unless the build sets EXPO_PUBLIC_SENTRY_DSN
 * (a DSN only allows sending reports, so it's safe to ship in the app), and
 * never in development or on the web preview.
 *
 * Reports carry the error, stack trace, device model, OS and app version. They
 * carry no account id, email, name or subscription data: personal data is off,
 * and URLs lose their query strings and fragments (sign-in tokens live there).
 */
export const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() || null;

export function crashReportingEnabled(dsn: string | null = SENTRY_DSN, dev: boolean = __DEV__, os: string = Platform.OS): boolean {
  return !!dsn && !dev && os !== 'web';
}

/** "https://x.supabase.co/auth/v1/verify?token=…#access_token=…" → "https://x.supabase.co/auth/v1/verify". */
export function stripUrl(url: unknown): unknown {
  if (typeof url !== 'string') return url;
  return url.replace(/[?#].*$/s, '');
}

type Breadcrumb = { category?: string; data?: Record<string, unknown>; message?: string };

/** Keeps a breadcrumb's shape but drops anything that could identify the user. */
export function scrubBreadcrumb<T extends Breadcrumb>(crumb: T): T | null {
  // Console output can include whatever the app logged; leave it out entirely.
  if (crumb.category === 'console') return null;
  if (crumb.data && 'url' in crumb.data) return { ...crumb, data: { ...crumb.data, url: stripUrl(crumb.data.url) } };
  return crumb;
}

type Event = { request?: { url?: string; query_string?: unknown; cookies?: unknown; headers?: unknown }; user?: unknown };

export function scrubEvent<T extends Event>(event: T): T {
  const out = { ...event };
  delete out.user;
  if (out.request) out.request = { url: stripUrl(out.request.url) as string | undefined };
  return out;
}

let started = false;

/** Starts Sentry once, at app start. Does nothing when crash reporting is off. */
export function initCrashReporting() {
  if (started || !crashReportingEnabled()) return;
  started = true;
  Sentry.init({
    dsn: SENTRY_DSN!,
    sendDefaultPii: false,
    environment: process.env.EXPO_PUBLIC_APP_ENV || 'production',
    release: `renewly@${Constants.expoConfig?.version ?? '1.0.0'}`,
    // Errors only: no performance tracing, session replay or screenshots.
    tracesSampleRate: 0,
    attachScreenshot: false,
    attachViewHierarchy: false,
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
    beforeSend: (event) => scrubEvent(event),
  });
}

/** Wraps the root component so render crashes are reported too; unchanged when reporting is off. */
export function withCrashReporting(Root: React.ComponentType): React.ComponentType {
  return crashReportingEnabled() ? Sentry.wrap(Root as React.ComponentType<Record<string, unknown>>) : Root;
}
