import { describe, expect, it } from '@jest/globals';

import type { Preferences, Subscription } from '../lib/types';
import { type LocalState, linkAccount, mergeRemote, runSync } from './engine';
import { toRow } from './mapping';
import { EMPTY_SYNC_STATE, FreePlanLimitError, type ProfileRow, type Remote, type SubscriptionRow } from './types';

/**
 * In-memory server with the same rules as the SQL triggers: last write wins,
 * deletes stick, server cursor, and (when `freeLimit` is set) the free plan limit.
 */
class FakeServer {
  rows = new Map<string, SubscriptionRow>();
  profile: ProfileRow | null = null;
  freeLimit: number | null = null;
  calls = 0;
  private clock = Date.parse('2027-01-01T00:00:00Z');
  tick() {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }
  remote(): Remote {
    return {
      upsertSubscriptions: async (rows) => {
        this.calls++;
        // Like a single SQL statement, a batch can share one timestamp: the id breaks ties.
        const ts = this.tick();
        const next = new Map(this.rows);
        const counts = (r?: SubscriptionRow) => !!r && !r.deleted_at && r.status !== 'cancelled';
        let adds = false;
        for (const r of rows) {
          const old = next.get(r.id);
          if (old && Date.parse(r.updated_at) < Date.parse(old.updated_at)) continue;
          if (old?.deleted_at && !r.deleted_at) continue;
          if (counts(r) && !counts(old)) adds = true;
          next.set(r.id, { ...r, server_updated_at: ts });
        }
        // All or nothing, like the AFTER trigger raising inside the statement.
        if (adds && this.freeLimit !== null && [...next.values()].filter((r) => counts(r)).length > this.freeLimit) {
          throw new FreePlanLimitError();
        }
        this.rows = next;
      },
      pullSubscriptions: async (after, limit) => {
        const key = (r: { server_updated_at?: string; id: string }) => `${r.server_updated_at}|${r.id}`;
        return [...this.rows.values()]
          .sort((a, b) => key(a).localeCompare(key(b)))
          .filter((r) => !after || key(r) > key({ server_updated_at: after.ts, id: after.id }))
          .slice(0, limit);
      },
      upsertProfile: async (p) => {
        if (this.profile && Date.parse(p.updated_at) < Date.parse(this.profile.updated_at)) return;
        this.profile = { ...p, server_updated_at: this.tick() };
      },
      getProfile: async () => this.profile,
    };
  }
}

const PREFS: Preferences = {
  currency: 'USD',
  defaultReminderOffsets: [3, 1],
  reminderHour: 9,
  notificationsEnabled: true,
  onboarded: true,
  pro: false,
};

let n = 0;
function sub(name: string, updatedAt = '2027-01-01T10:00:00.000Z', extra: Partial<Subscription> = {}): Subscription {
  n++;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    name,
    category: 'other',
    amountMinor: 1000,
    currency: 'USD',
    cycle: { unit: 'month', count: 1 },
    nextDate: '2027-02-01',
    anchorDay: 1,
    status: 'active',
    isTrial: false,
    reminderOffsets: [],
    priceHistory: [],
    payments: [],
    createdAt: updatedAt,
    updatedAt,
    ...extra,
  };
}

/** A device: its local state plus the store-style updaters the engine expects. */
function device(initial: Partial<LocalState> = {}) {
  let state: LocalState = { subscriptions: [], preferences: PREFS, sync: { ...EMPTY_SYNC_STATE }, ...initial };
  return {
    get state() {
      return state;
    },
    set(fn: (s: LocalState) => LocalState) {
      state = fn(state);
    },
    sync(server: FakeServer) {
      return runSync(server.remote(), () => state, {
        subscriptions: (fn) => (state = { ...state, subscriptions: fn(state.subscriptions) }),
        preferences: (p) => (state = { ...state, preferences: { ...state.preferences, ...p } }),
        sync: (fn) => (state = { ...state, sync: fn(state.sync) }),
      });
    },
    link(userId: string) {
      state = { ...state, sync: linkAccount(state, userId) };
    },
  };
}

const USER = 'aaaaaaaa-0000-4000-8000-000000000000';

describe('first sign-in', () => {
  it('uploads existing local data and the profile', async () => {
    const server = new FakeServer();
    const a = device({ subscriptions: [sub('Netflix'), sub('Spotify')] });
    a.link(USER);
    const r = await a.sync(server);
    expect(r.pushed).toBe(2);
    expect([...server.rows.values()].map((x) => x.name).sort()).toEqual(['Netflix', 'Spotify']);
    expect(server.profile?.currency).toBe('USD');
    expect(a.state.sync.dirtyIds).toEqual([]);
    expect(a.state.sync.lastSyncedAt).not.toBeNull();
  });

  it('downloads everything on a second device and skips onboarding', async () => {
    const server = new FakeServer();
    const a = device({ subscriptions: [sub('Netflix')], preferences: { ...PREFS, currency: 'EUR' } });
    a.set((s) => ({ ...s, sync: { ...s.sync, prefsUpdatedAt: '2027-01-01T09:00:00.000Z' } }));
    a.link(USER);
    await a.sync(server);

    const b = device({ preferences: { ...PREFS, onboarded: false } });
    b.link(USER);
    await b.sync(server);
    expect(b.state.subscriptions.map((s) => s.name)).toEqual(['Netflix']);
    expect(b.state.preferences.currency).toBe('EUR');
    expect(b.state.preferences.onboarded).toBe(true);
  });
});

describe('two devices', () => {
  async function pair() {
    const server = new FakeServer();
    const netflix = sub('Netflix');
    const a = device({ subscriptions: [netflix] });
    a.link(USER);
    await a.sync(server);
    const b = device();
    b.link(USER);
    await b.sync(server);
    return { server, a, b, id: netflix.id };
  }

  const edit = (d: ReturnType<typeof device>, id: string, patch: Partial<Subscription>) =>
    d.set((s) => ({
      ...s,
      subscriptions: s.subscriptions.map((x) => (x.id === id ? { ...x, ...patch } : x)),
      sync: { ...s.sync, dirtyIds: [...s.sync.dirtyIds, id] },
    }));

  it('propagates an edit', async () => {
    const { server, a, b, id } = await pair();
    edit(a, id, { amountMinor: 1799, updatedAt: '2027-01-02T00:00:00.000Z' });
    await a.sync(server);
    await b.sync(server);
    expect(b.state.subscriptions[0].amountMinor).toBe(1799);
  });

  it('keeps the newer of two conflicting edits on both devices', async () => {
    const { server, a, b, id } = await pair();
    edit(a, id, { name: 'Netflix (A)', updatedAt: '2027-01-03T00:00:00.000Z' });
    edit(b, id, { name: 'Netflix (B)', updatedAt: '2027-01-02T00:00:00.000Z' });
    await a.sync(server);
    await b.sync(server); // B's older edit is rejected by the server, then B pulls A's
    await a.sync(server);
    expect(a.state.subscriptions[0].name).toBe('Netflix (A)');
    expect(b.state.subscriptions[0].name).toBe('Netflix (A)');
    expect(b.state.sync.dirtyIds).toEqual([]);
  });

  it('propagates deletions and does not resurrect them from a stale device', async () => {
    const { server, a, b, id } = await pair();
    a.set((s) => ({
      ...s,
      subscriptions: [],
      sync: { ...s.sync, tombstones: [{ id, deletedAt: '2027-01-05T00:00:00.000Z' }] },
    }));
    edit(b, id, { name: 'stale edit', updatedAt: '2027-01-04T00:00:00.000Z' });
    await a.sync(server);
    await b.sync(server);
    expect(b.state.subscriptions).toEqual([]);
    expect(server.rows.get(id)?.deleted_at).toBe('2027-01-05T00:00:00.000Z');
    expect(a.state.sync.tombstones).toEqual([]);
  });

  it('only pulls what changed since the last sync', async () => {
    const { server, a, b } = await pair();
    const added = sub('Disney+', '2027-01-06T00:00:00.000Z');
    a.set((s) => ({ ...s, subscriptions: [...s.subscriptions, added], sync: { ...s.sync, dirtyIds: [added.id] } }));
    await a.sync(server);
    const r = await b.sync(server);
    expect(r.pulled).toBe(1);
    expect(b.state.subscriptions.map((s) => s.name).sort()).toEqual(['Disney+', 'Netflix']);
  });

  it('syncs preference changes with last-write-wins', async () => {
    const { server, a, b } = await pair();
    a.set((s) => ({
      ...s,
      preferences: { ...s.preferences, currency: 'GBP', reminderHour: 20 },
      sync: { ...s.sync, profileDirty: true, prefsUpdatedAt: '2027-02-01T00:00:00.000Z' },
    }));
    await a.sync(server);
    await b.sync(server);
    expect(b.state.preferences.currency).toBe('GBP');
    expect(b.state.preferences.reminderHour).toBe(20);
    // Per-device settings are never synced.
    expect(server.profile).not.toHaveProperty('pro');
  });
});

describe('free plan limit on the server', () => {
  it('syncs everything else and holds back only the rows over the limit', async () => {
    const server = new FakeServer();
    server.freeLimit = 2;
    const subs = [sub('One'), sub('Two'), sub('Three'), sub('Four', undefined, { status: 'cancelled' })];
    const a = device({ subscriptions: subs });
    a.link(USER);
    const r = await a.sync(server);

    expect(r.heldBack).toEqual([subs[2].id]);
    expect(r.pushed).toBe(3);
    expect([...server.rows.values()].map((x) => x.name).sort()).toEqual(['Four', 'One', 'Two']);
    // The held-back subscription stays on the device, queued for later.
    expect(a.state.subscriptions).toHaveLength(4);
    expect(a.state.sync.dirtyIds).toEqual([subs[2].id]);
    expect(a.state.sync.lastSyncedAt).not.toBeNull();
  });

  it('uploads the held-back rows once the account has Pro', async () => {
    const server = new FakeServer();
    server.freeLimit = 1;
    const subs = [sub('One'), sub('Two')];
    const a = device({ subscriptions: subs });
    a.link(USER);
    expect((await a.sync(server)).heldBack).toEqual([subs[1].id]);

    server.freeLimit = null; // the webhook recorded the purchase
    const r = await a.sync(server);
    expect(r.heldBack).toEqual([]);
    expect(server.rows.size).toBe(2);
    expect(a.state.sync.dirtyIds).toEqual([]);
  });

  it('keeps edits and deletions of existing subscriptions syncing at the limit', async () => {
    const server = new FakeServer();
    server.freeLimit = 1;
    const one = sub('One');
    const a = device({ subscriptions: [one] });
    a.link(USER);
    await a.sync(server);

    const extra = sub('Extra', '2027-01-02T10:00:00.000Z');
    a.set((s) => ({
      ...s,
      subscriptions: [{ ...one, name: 'One renamed', updatedAt: '2027-01-02T11:00:00.000Z' }, extra],
      sync: { ...s.sync, dirtyIds: [one.id, extra.id] },
    }));
    const r = await a.sync(server);
    expect(r.heldBack).toEqual([extra.id]);
    expect(server.rows.get(one.id)?.name).toBe('One renamed');
  });

  it('sends one request when nothing is over the limit', async () => {
    const server = new FakeServer();
    server.freeLimit = 5;
    const a = device({ subscriptions: [sub('One'), sub('Two')] });
    a.link(USER);
    await a.sync(server);
    expect(server.calls).toBe(1);
  });

  it('does not swallow other errors', async () => {
    const server = new FakeServer();
    const remote = server.remote();
    remote.upsertSubscriptions = async () => {
      throw new Error('network down');
    };
    const a = device({ subscriptions: [sub('One')] });
    a.link(USER);
    await expect(
      runSync(remote, () => a.state, { subscriptions: () => {}, preferences: () => {}, sync: () => {} }),
    ).rejects.toThrow('network down');
  });
});

describe('robustness', () => {
  it('keeps an edit made while a push is in flight', async () => {
    const server = new FakeServer();
    const s1 = sub('Netflix');
    const a = device({ subscriptions: [s1] });
    a.link(USER);
    const remote = server.remote();
    const slow: Remote = {
      ...remote,
      upsertSubscriptions: async (rows) => {
        await remote.upsertSubscriptions(rows);
        // The user edits the same subscription before the push finishes.
        a.set((s) => ({
          ...s,
          subscriptions: s.subscriptions.map((x) => ({ ...x, name: 'Edited', updatedAt: '2027-01-09T00:00:00.000Z' })),
        }));
      },
    };
    await runSync(slow, () => a.state, {
      subscriptions: (fn) => a.set((s) => ({ ...s, subscriptions: fn(s.subscriptions) })),
      preferences: (p) => a.set((s) => ({ ...s, preferences: { ...s.preferences, ...p } })),
      sync: (fn) => a.set((s) => ({ ...s, sync: fn(s.sync) })),
    });
    expect(a.state.subscriptions[0].name).toBe('Edited');
    expect(a.state.sync.dirtyIds).toEqual([s1.id]);
  });

  it('pages through large pulls', async () => {
    const server = new FakeServer();
    const many = Array.from({ length: 1203 }, (_, i) => sub(`S${i}`));
    await server.remote().upsertSubscriptions(many.map(toRow));
    const b = device();
    b.link(USER);
    const r = await b.sync(server);
    expect(r.pulled).toBe(1203);
    expect(b.state.subscriptions).toHaveLength(1203);
  });

  it('mergeRemote never replaces a newer local copy', () => {
    const mine = sub('Mine', '2027-03-01T00:00:00.000Z');
    const theirs = { ...toRow(mine), name: 'Old', updated_at: '2027-02-01T00:00:00+00:00' };
    expect(mergeRemote([mine], [theirs])[0].name).toBe('Mine');
  });

  it('refuses to run before an account is linked', async () => {
    await expect(device().sync(new FakeServer())).rejects.toThrow('Not linked');
  });
});
