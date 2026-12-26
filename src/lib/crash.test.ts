import { describe, expect, it, jest } from '@jest/globals';

import { crashReportingEnabled, scrubBreadcrumb, scrubEvent, stripUrl } from './crash';

jest.mock('@sentry/react-native', () => ({ init: jest.fn(), wrap: jest.fn((c: unknown) => c) }));

describe('crash reporting', () => {
  it('runs only in release phone builds with a DSN', () => {
    expect(crashReportingEnabled('https://k@o.ingest.sentry.io/1', false, 'ios')).toBe(true);
    expect(crashReportingEnabled(null, false, 'ios')).toBe(false);
    expect(crashReportingEnabled('https://k@o.ingest.sentry.io/1', true, 'ios')).toBe(false);
    expect(crashReportingEnabled('https://k@o.ingest.sentry.io/1', false, 'web')).toBe(false);
  });

  it('drops query strings and fragments, where sign-in tokens live', () => {
    expect(stripUrl('https://x.supabase.co/auth/v1/verify?token=abc#access_token=def')).toBe('https://x.supabase.co/auth/v1/verify');
    expect(stripUrl('https://x.supabase.co/rest/v1/subscriptions')).toBe('https://x.supabase.co/rest/v1/subscriptions');
    expect(stripUrl(undefined)).toBeUndefined();
  });

  it('leaves out console output and scrubs request URLs in breadcrumbs', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'ada@example.com' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'fetch', data: { url: 'https://a.io/x?email=ada@example.com', status_code: 200 } })).toEqual({
      category: 'fetch',
      data: { url: 'https://a.io/x', status_code: 200 },
    });
  });

  it('removes the user and request details from events', () => {
    const out = scrubEvent({ user: { id: 'u1', email: 'ada@example.com' }, request: { url: 'https://a.io/p?q=1', cookies: 'c', headers: { a: 'b' } } });
    expect(out).toEqual({ request: { url: 'https://a.io/p' } });
  });
});
