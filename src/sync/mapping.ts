import type { Preferences, Subscription } from '../lib/types';
import type { ProfileRow, SubscriptionRow } from './types';

const iso = (t: string) => new Date(t).toISOString();

export function toRow(s: Subscription): SubscriptionRow {
  return {
    id: s.id,
    service_id: s.serviceId ?? null,
    name: s.name,
    category: s.category,
    amount_minor: s.amountMinor,
    currency: s.currency,
    cycle_unit: s.cycle.unit,
    cycle_count: s.cycle.count,
    next_date: s.nextDate,
    anchor_day: s.anchorDay,
    status: s.status,
    is_trial: s.isTrial,
    payment_method: s.paymentMethod ?? null,
    notes: s.notes ?? null,
    url: s.url ?? null,
    cancel_url: s.cancelUrl ?? null,
    reminder_offsets: s.reminderOffsets,
    price_history: s.priceHistory,
    payments: s.payments,
    cancellation: s.cancellation ?? null,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
    deleted_at: null,
  };
}

export function fromRow(r: SubscriptionRow): Subscription {
  return {
    id: r.id,
    serviceId: r.service_id ?? undefined,
    name: r.name,
    category: r.category,
    amountMinor: Number(r.amount_minor),
    currency: r.currency,
    cycle: { unit: r.cycle_unit, count: r.cycle_count },
    nextDate: r.next_date,
    anchorDay: r.anchor_day,
    status: r.status,
    isTrial: r.is_trial,
    paymentMethod: r.payment_method ?? undefined,
    notes: r.notes ?? undefined,
    url: r.url ?? undefined,
    cancelUrl: r.cancel_url ?? undefined,
    reminderOffsets: r.reminder_offsets ?? [],
    priceHistory: r.price_history ?? [],
    payments: r.payments ?? [],
    cancellation: r.cancellation ?? undefined,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

export function tombstoneRow(local: Subscription | undefined, id: string, deletedAt: string): SubscriptionRow {
  // The server needs a complete row in case it never saw this subscription.
  const base: SubscriptionRow = local
    ? toRow(local)
    : {
        id,
        service_id: null,
        name: 'Deleted',
        category: 'other',
        amount_minor: 0,
        currency: 'USD',
        cycle_unit: 'month',
        cycle_count: 1,
        next_date: '1970-01-01',
        anchor_day: 1,
        status: 'cancelled',
        is_trial: false,
        payment_method: null,
        notes: null,
        url: null,
        cancel_url: null,
        reminder_offsets: [],
        price_history: [],
        payments: [],
        cancellation: null,
        created_at: deletedAt,
        updated_at: deletedAt,
        deleted_at: null,
      };
  return { ...base, updated_at: deletedAt, deleted_at: deletedAt };
}

/** Preferences that follow the account. Pro status, notification permission and onboarding stay per device. */
export type SyncedPreferences = Pick<Preferences, 'currency' | 'name' | 'defaultReminderOffsets' | 'reminderHour'>;

export const SYNCED_PREFERENCE_KEYS: (keyof SyncedPreferences)[] = ['currency', 'name', 'defaultReminderOffsets', 'reminderHour'];

export function toProfileRow(userId: string, p: Preferences, updatedAt: string, timezone?: string): ProfileRow {
  return {
    user_id: userId,
    display_name: p.name?.trim() || null,
    currency: p.currency,
    timezone: timezone ?? null,
    default_reminder_offsets: p.defaultReminderOffsets,
    reminder_hour: p.reminderHour,
    updated_at: updatedAt,
  };
}

export function fromProfileRow(r: ProfileRow): SyncedPreferences {
  return {
    currency: r.currency.trim(),
    name: r.display_name ?? undefined,
    defaultReminderOffsets: r.default_reminder_offsets ?? [],
    reminderHour: r.reminder_hour,
  };
}
