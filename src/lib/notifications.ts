import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { localDateAt, todayISO } from './dates';
import { planReminders } from './reminders';
import type { Preferences, Subscription } from './types';

const supported = Platform.OS === 'ios' || Platform.OS === 'android';

if (supported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!supported) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('renewals', {
      name: 'Renewal reminders',
      // eslint-disable-next-line import/namespace -- re-exported via `export *`; verified by tsc
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export type NotificationPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/** Whether the phone lets Renewly show reminders, without asking. */
export async function notificationPermission(): Promise<NotificationPermission> {
  if (!supported) return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

/** How many reminders are scheduled on this phone right now. */
export async function scheduledReminderCount(): Promise<number | null> {
  if (!supported) return null;
  return (await Notifications.getAllScheduledNotificationsAsync()).length;
}

/**
 * Local reminders are rebuilt from scratch whenever subscriptions or
 * preferences change, so edited billing dates never leave stale reminders.
 * Server-side reminders (Supabase scheduled jobs) will add a second layer.
 */
export async function syncReminders(subs: Subscription[], prefs: Preferences): Promise<number> {
  if (!supported) return 0;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!prefs.notificationsEnabled) return 0;
  const { granted } = await Notifications.getPermissionsAsync();
  if (!granted) return 0;

  const now = new Date();
  let scheduled = 0;
  for (const r of planReminders(subs, todayISO(now))) {
    const fireAt = localDateAt(r.date, prefs.reminderHour);
    if (fireAt <= now) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: r.title, body: r.body, data: { subscriptionId: r.subscriptionId } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
        channelId: 'renewals',
      },
    });
    scheduled++;
  }
  return scheduled;
}
