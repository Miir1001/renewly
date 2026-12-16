import { describe, expect, it, jest } from '@jest/globals';
import { createClient } from '@supabase/supabase-js';

import { supabaseRemote } from './supabase';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() }));

/** Records the HTTP requests supabase-js makes, answering each with `reply`. */
function recordingClient(reply: unknown = []) {
  const calls: { method: string; url: URL; headers: Headers; body: unknown }[] = [];
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      method: init?.method ?? 'GET',
      url: new URL(String(input)),
      headers: new Headers(init?.headers),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return new Response(JSON.stringify(reply), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const client = createClient('https://example.supabase.co', 'anon-key', {
    global: { fetch: fetchImpl as typeof fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { client, calls };
}

describe('supabaseRemote', () => {
  it('pulls from the start in (server_updated_at, id) order', async () => {
    const { client, calls } = recordingClient();
    await supabaseRemote(client, 'u1').pullSubscriptions(null, 500);
    const url = calls[0].url;
    expect(url.pathname).toBe('/rest/v1/subscriptions');
    expect(url.searchParams.get('order')).toBe('server_updated_at.asc,id.asc');
    expect(url.searchParams.get('limit')).toBe('500');
    expect(url.searchParams.get('or')).toBeNull();
  });

  it('pulls strictly after a cursor, keeping microseconds and the +00:00 offset intact', async () => {
    const { client, calls } = recordingClient();
    const ts = '2027-01-01T10:00:00.123456+00:00';
    await supabaseRemote(client, 'u1').pullSubscriptions({ ts, id: 'abc' }, 500);
    expect(calls[0].url.searchParams.get('or')).toBe(
      `(server_updated_at.gt."${ts}",and(server_updated_at.eq."${ts}",id.gt.abc))`,
    );
    // "+" must be percent-encoded, or the server would read it as a space.
    expect(calls[0].url.search).toContain('%2B00%3A00');
  });

  it('upserts subscriptions in batches, merging on id', async () => {
    const { client, calls } = recordingClient(null);
    const rows = Array.from({ length: 450 }, (_, i) => ({ id: String(i) }) as never);
    await supabaseRemote(client, 'u1').upsertSubscriptions(rows);
    expect(calls.map((c) => (c.body as unknown[]).length)).toEqual([200, 200, 50]);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url.searchParams.get('on_conflict')).toBe('id');
    expect(calls[0].headers.get('Prefer')).toContain('resolution=merge-duplicates');
  });

  it('reads only the signed-in user’s profile', async () => {
    const { client, calls } = recordingClient(null);
    await supabaseRemote(client, 'u1').getProfile();
    expect(calls[0].url.pathname).toBe('/rest/v1/profiles');
    expect(calls[0].url.searchParams.get('user_id')).toBe('eq.u1');
  });
});
