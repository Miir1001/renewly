import type { CycleUnit } from '../lib/billing';
import type { CategoryId, PaymentRecord, PricePoint, SubscriptionStatus } from '../lib/types';

/** A row of public.subscriptions as the API returns it. */
export interface SubscriptionRow {
  id: string;
  user_id?: string;
  service_id: string | null;
  name: string;
  category: CategoryId;
  amount_minor: number;
  currency: string;
  cycle_unit: CycleUnit;
  cycle_count: number;
  next_date: string;
  anchor_day: number;
  status: SubscriptionStatus;
  is_trial: boolean;
  payment_method: string | null;
  notes: string | null;
  url: string | null;
  cancel_url: string | null;
  reminder_offsets: number[];
  price_history: PricePoint[];
  payments: PaymentRecord[];
  cancellation: { requestedAt?: string; confirmedAt?: string } | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at?: string;
}

/** A row of public.profiles. */
export interface ProfileRow {
  user_id: string;
  display_name: string | null;
  currency: string;
  timezone: string | null;
  default_reminder_offsets: number[];
  reminder_hour: number;
  updated_at: string;
  server_updated_at?: string;
}

/**
 * The server refused a write because it would take a free user past the
 * free plan's subscription limit (Postgres error RNW01, see the pro_limit
 * migration). Nothing in the refused batch was stored.
 */
export class FreePlanLimitError extends Error {
  constructor() {
    super('Free plan limit reached on the server');
    this.name = 'FreePlanLimitError';
  }
}

/** What the sync engine needs from the server. Implemented with Supabase, and in memory for tests. */
export interface Remote {
  /** Stores all rows or none. Throws FreePlanLimitError if they'd go past the free plan limit. */
  upsertSubscriptions(rows: SubscriptionRow[]): Promise<void>;
  /** Rows strictly after `after` in (server_updated_at, id) order, oldest first, at most `limit`. */
  pullSubscriptions(after: Cursor | null, limit: number): Promise<SubscriptionRow[]>;
  upsertProfile(row: ProfileRow): Promise<void>;
  getProfile(): Promise<ProfileRow | null>;
}

/** Position in the server's change feed. `ts` is kept exactly as the server sent it (microseconds). */
export interface Cursor {
  ts: string;
  id: string;
}

export interface Tombstone {
  id: string;
  deletedAt: string;
}

/** Per-device sync bookkeeping, persisted with the app's data. */
export interface SyncState {
  /** The account this device's data is linked to; null until the first sign-in. */
  userId: string | null;
  /** Pull cursor: the last change this device has seen. */
  cursor: Cursor | null;
  /** Subscriptions changed locally since they were last pushed. */
  dirtyIds: string[];
  /** Subscriptions deleted locally that the server has not heard about yet. */
  tombstones: Tombstone[];
  profileDirty: boolean;
  /** When synced preferences were last edited on this device. */
  prefsUpdatedAt: string;
  lastSyncedAt: string | null;
}

export const EMPTY_SYNC_STATE: SyncState = {
  userId: null,
  cursor: null,
  dirtyIds: [],
  tombstones: [],
  profileDirty: false,
  prefsUpdatedAt: new Date(0).toISOString(),
  lastSyncedAt: null,
};
