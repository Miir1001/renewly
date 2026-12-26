import { Stack, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { Notice } from '../../components/settings/Notice';
import { SettingsGroup } from '../../components/settings/SettingsGroup';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { space } from '../../components/theme';
import { Card, Chip, Screen, Text } from '../../components/ui';
import { notificationPermission, requestNotificationPermission, scheduledReminderCount, type NotificationPermission } from '../../lib/notifications';
import { REMINDER_OPTIONS } from '../../lib/reminders';
import { useT } from '../../i18n';
import { useStore } from '../../state/store';

const HOURS = [7, 8, 9, 12, 18, 20, 21];

/** Renewal reminders: on or off, when, and how early. Shows whether the phone actually allows them. */
export default function NotificationSettings() {
  const { t } = useT();
  const { preferences, setPreferences, subscriptions } = useStore();
  const [permission, setPermission] = useState<NotificationPermission | null>(null);
  const [scheduled, setScheduled] = useState<number | null>(null);

  const refresh = useCallback(() => {
    notificationPermission().then(setPermission).catch(() => setPermission('unsupported'));
    scheduledReminderCount().then(setScheduled).catch(() => setScheduled(null));
  }, []);
  // Re-check when coming back, e.g. from the phone's Settings app.
  useFocusEffect(refresh);

  const enabled = preferences.notificationsEnabled;

  const toggle = async (on: boolean) => {
    if (on) {
      const granted = await requestNotificationPermission();
      refresh();
      // Blocked on the phone: the banner explains how to allow them. Where reminders can't run
      // (the web preview), the choice is still saved for the phone apps.
      if (!granted && permission !== 'unsupported') return;
    }
    setPreferences({ notificationsEnabled: on });
    // Reminders are rescheduled by the store; count them again shortly after.
    setTimeout(refresh, 800);
  };

  const toggleOffset = (days: number) => {
    const has = preferences.defaultReminderOffsets.includes(days);
    setPreferences({
      defaultReminderOffsets: has
        ? preferences.defaultReminderOffsets.filter((d) => d !== days)
        : [...preferences.defaultReminderOffsets, days].sort((a, b) => b - a),
    });
  };

  const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: t('row.notifications') }} />
      {permission === 'unsupported' ? (
        <Notice title="Reminders work in the iPhone and Android apps" body="This preview can’t show notifications. Your choices here are saved and used on your phone." />
      ) : permission === 'denied' ? (
        <Notice
          tone="warning"
          title="Notifications are off for Renewly"
          body="Your phone is blocking Renewly’s reminders. Allow notifications in Settings to get them."
          action={{ title: 'Open Settings', onPress: () => Linking.openSettings() }}
        />
      ) : enabled && permission === 'undetermined' ? (
        <Notice
          tone="warning"
          title="Allow notifications"
          body="Renewly needs permission to remind you before renewals."
          action={{ title: 'Allow', onPress: () => toggle(true) }}
        />
      ) : null}

      <SettingsGroup
        footer={
          enabled && scheduled != null && permission === 'granted'
            ? `${scheduled} reminder${scheduled === 1 ? '' : 's'} scheduled on this phone for ${subscriptions.length} subscription${subscriptions.length === 1 ? '' : 's'}.`
            : 'Get a reminder before each subscription renews or a free trial ends.'
        }
      >
        <SettingsRow
          icon="notifications"
          tone="red"
          title="Renewal reminders"
          toggle={{ value: enabled, onChange: toggle, disabled: permission === 'denied' && !enabled }}
        />
      </SettingsGroup>

      <View style={{ gap: space.sm, opacity: enabled ? 1 : 0.5 }} pointerEvents={enabled ? 'auto' : 'none'}>
        <Text variant="footnote" muted style={{ paddingHorizontal: space.lg, textTransform: 'uppercase', letterSpacing: 0.4 }}>
          Reminder time
        </Text>
        <Card style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {HOURS.map((h) => (
            <Chip key={h} label={hourLabel(h)} selected={preferences.reminderHour === h} onPress={() => setPreferences({ reminderHour: h })} />
          ))}
        </Card>
        <Text variant="footnote" muted style={{ paddingHorizontal: space.lg, marginTop: space.md, textTransform: 'uppercase', letterSpacing: 0.4 }}>
          Default reminders for new subscriptions
        </Text>
        <Card style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {REMINDER_OPTIONS.map((o) => (
            <Chip key={o.days} label={o.label} selected={preferences.defaultReminderOffsets.includes(o.days)} onPress={() => toggleOffset(o.days)} />
          ))}
        </Card>
        <Text variant="footnote" muted style={{ paddingHorizontal: space.lg }}>
          {Platform.OS === 'ios' ? 'iOS keeps up to 64 reminders at a time; Renewly schedules the soonest ones first.' : 'You can change reminders for each subscription when you edit it.'}
        </Text>
      </View>
    </Screen>
  );
}
