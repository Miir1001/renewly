import type { Preferences, Subscription } from '../lib/types';
import { fromProfileRow, fromRow, type SyncedPreferences, toProfileRow, toRow, tombstoneRow } from './mapping';
import { FreePlanLimitError, type Remote, type SubscriptionRow, type SyncState } from './types';

/**
 * Local-first sync. One run:
 *   1. push locally changed subscriptions, deletions and preferences;
 *   2. pull everything the server changed since the cursor;
 *   3. merge: the newer `updatedAt` wins; server deletions remove local copies.
 *
 * The engine never holds the app state itself. It reads a snapshot through
 * `getState` and hands back pure updater functions, so edits the user makes
 * while a sync is in flight are never overwritten.
 */

export interface LocalState {
  subscriptions: Subscription[];
  preferences: Preferences;
  sync: SyncState;
}

export interface SyncResult {
  pushed: number;
  pulled: number;
  /**
   * Subscriptions the server refused because the account is on the free plan
   * and already at its limit. They stay on this device, queued, and upload
   * once the account has Pro or a slot is freed.
   */
  heldBack: string[];
}

const PAGE = 500;
const time = (t: string) => Date.parse(t);

/** Marks every local record for upload: used the first time a device signs in. */
export function linkAccount(state: LocalState, userId: string): SyncState {
  return {
    ...state.sync,
    userId,
    cursor: null,
    dirtyIds: state.subscriptions.map((s) => s.id),
    tombstones: [],
    profileDirty: state.preferences.onboarded,
  };
}

/** Applies server rows to local subscriptions. Pure. */
export function mergeRemote(local: Subscription[], rows: SubscriptionRow[]): Subscription[] {
  const byId = new Map(local.map((s) => [s.id, s]));
  for (const row of rows) {
    const mine = byId.get(row.id);
    if (row.deleted_at) {
      if (!mine || time(row.deleted_at) >= time(mine.updatedAt)) byId.delete(row.id);
      continue;
    }
    if (!mine || time(row.updated_at) >= time(mine.updatedAt)) byId.set(row.id, fromRow(row));
  }
  return [...byId.values()];
}

export async function runSync(
  remote: Remote,
  getState: () => LocalState,
  update: {
    subscriptions: (fn: (subs: Subscription[]) => Subscription[]) => void;
    preferences: (patch: Partial<SyncedPreferences> & { onboarded?: boolean }) => void;
    sync: (fn: (s: SyncState) => SyncState) => void;
  },
  opts: { timezone?: string; now?: () => Date } = {},
): Promise<SyncResult> {
  const now = opts.now ?? (() => new Date());
  const start = getState();
  const userId = start.sync.userId;
  if (!userId) throw new Error('Not linked to an account');

  // 1. Push.
  const dirty = new Set(start.sync.dirtyIds);
  const pushedVersions = new Map<string, string>();
  const rows: SubscriptionRow[] = [];
  for (const s of start.subscriptions) {
    if (dirty.has(s.id)) {
      rows.push(toRow(s));
      pushedVersions.set(s.id, s.updatedAt);
    }
  }
  const subsById = new Map(start.subscriptions.map((s) => [s.id, s]));
  for (const t of start.sync.tombstones) rows.push(tombstoneRow(subsById.get(t.id), t.id, t.deletedAt));
  const heldBack: string[] = [];
  if (rows.length) {
    try {
      await remote.upsertSubscriptions(rows);
    } catch (e) {
      if (!(e instanceof FreePlanLimitError)) throw e;
      // The batch was refused as a whole. Send rows one by one so everything
      // else still syncs and only the rows over the limit stay behind.
      for (const row of rows) {
        try {
          await remote.upsertSubscriptions([row]);
        } catch (e2) {
          if (!(e2 instanceof FreePlanLimitError)) throw e2;
          heldBack.push(row.id);
          pushedVersions.delete(row.id); // stays dirty
        }
      }
    }
  }

  const profilePushed = start.sync.profileDirty;
  const prefsVersion = start.sync.prefsUpdatedAt;
  if (profilePushed) await remote.upsertProfile(toProfileRow(userId, start.preferences, prefsVersion, opts.timezone));

  const pushedTombstones = new Set(start.sync.tombstones.map((t) => t.id));
  update.sync((s) => ({
    ...s,
    // Keep ids the user edited again while we were pushing.
    dirtyIds: s.dirtyIds.filter((id) => {
      const v = pushedVersions.get(id);
      if (v === undefined) return true;
      const cur = getState().subscriptions.find((x) => x.id === id);
      return !!cur && cur.updatedAt !== v;
    }),
    tombstones: s.tombstones.filter((t) => !pushedTombstones.has(t.id)),
    profileDirty: s.profileDirty && !(profilePushed && s.prefsUpdatedAt === prefsVersion),
  }));

  // 2. Pull everything after the cursor, page by page.
  let cursor = start.sync.cursor;
  const pulled: SubscriptionRow[] = [];
  for (;;) {
    const page = await remote.pullSubscriptions(cursor, PAGE);
    pulled.push(...page);
    const last = page[page.length - 1];
    if (last?.server_updated_at) cursor = { ts: last.server_updated_at, id: last.id };
    if (page.length < PAGE) break;
  }

  // 3. Merge. Rows we just pushed come back too; merging them is a no-op.
  const stillDirty = new Set(getState().sync.dirtyIds);
  const toApply = pulled.filter((r) => !stillDirty.has(r.id));
  if (toApply.length) update.subscriptions((subs) => mergeRemote(subs, toApply));

  const profile = await remote.getProfile();
  if (profile) {
    const local = getState();
    if (!local.sync.profileDirty && time(profile.updated_at) > time(local.sync.prefsUpdatedAt)) {
      update.preferences({ ...fromProfileRow(profile), onboarded: true });
      update.sync((s) => ({ ...s, prefsUpdatedAt: new Date(profile.updated_at).toISOString() }));
    } else if (!local.preferences.onboarded) {
      update.preferences({ onboarded: true });
    }
  }

  update.sync((s) => ({ ...s, cursor, lastSyncedAt: now().toISOString() }));
  return { pushed: rows.length - heldBack.length, pulled: toApply.length, heldBack };
}
