import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, Share, Switch, View } from 'react-native';

import { space, useTheme } from '../../components/theme';
import { Badge, Card, Chip, Divider, Field, LargeTitle, Row, Screen, SectionHeader, Text, Button } from '../../components/ui';
import { requestNotificationPermission } from '../../lib/notifications';
import { REMINDER_OPTIONS } from '../../lib/reminders';
import { CURRENCIES } from '../../lib/money';
import { useStore } from '../../state/store';

function confirm(title: string, message: string, onOk: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onOk();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Continue', style: 'destructive', onPress: onOk },
  ]);
}

export default function Profile() {
  const { c } = useTheme();
  const { preferences, setPreferences, exportData, importData, reset, subscriptions } = useStore();
  const [showCurrencies, setShowCurrencies] = useState(false);
  const [importText, setImportText] = useState('');
  const [showImport, setShowImport] = useState(false);

  const toggleOffset = (days: number) => {
    const has = preferences.defaultReminderOffsets.includes(days);
    setPreferences({
      defaultReminderOffsets: has
        ? preferences.defaultReminderOffsets.filter((d) => d !== days)
        : [...preferences.defaultReminderOffsets, days].sort((a, b) => b - a),
    });
  };

  return (
    <Screen>
      <LargeTitle title="Profile" />

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="person" size={26} color={c.accent} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="headline">{preferences.name || 'Your Renewly'}</Text>
          {preferences.pro ? <Badge label="PRO" tone="success" /> : <Badge label="FREE" tone="neutral" />}
        </View>
        {!preferences.pro ? <Button title="Upgrade" kind="secondary" onPress={() => router.push('/pro')} /> : null}
      </Card>

      <Field
        label="Name (optional)"
        value={preferences.name ?? ''}
        onChangeText={(name) => setPreferences({ name })}
        placeholder="What should we call you?"
        autoCapitalize="words"
      />

      <SectionHeader title="Preferences" />
      <Card padded={false}>
        <Row
          title="Reporting currency"
          subtitle="Totals are shown in this currency. Other currencies are listed separately, not converted."
          right={<Text variant="headline" color={c.accent}>{preferences.currency}</Text>}
          onPress={() => setShowCurrencies((v) => !v)}
        />
        {showCurrencies ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, padding: space.lg, paddingTop: 0 }}>
            {CURRENCIES.map((cur) => (
              <Chip
                key={cur.code}
                label={cur.code}
                selected={preferences.currency === cur.code}
                onPress={() => {
                  setPreferences({ currency: cur.code });
                  setShowCurrencies(false);
                }}
              />
            ))}
          </View>
        ) : null}
      </Card>

      <SectionHeader title="Notifications" />
      <Card padded={false}>
        <Row
          title="Renewal reminders"
          subtitle={Platform.OS === 'web' ? 'Reminders work in the iOS and Android apps.' : undefined}
          right={
            <Switch
              value={preferences.notificationsEnabled}
              accessibilityLabel="Renewal reminders"
              onValueChange={async (v) => {
                if (v) await requestNotificationPermission();
                setPreferences({ notificationsEnabled: v });
              }}
            />
          }
        />
        <Divider />
        <View style={{ padding: space.lg, gap: space.sm }}>
          <Text variant="footnote" muted>
            Default reminders for new subscriptions
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {REMINDER_OPTIONS.map((o) => (
              <Chip key={o.days} label={o.label} selected={preferences.defaultReminderOffsets.includes(o.days)} onPress={() => toggleOffset(o.days)} />
            ))}
          </View>
          <Text variant="footnote" muted style={{ marginTop: space.sm }}>
            Reminder time
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {[8, 9, 12, 18, 20].map((h) => (
              <Chip key={h} label={`${String(h).padStart(2, '0')}:00`} selected={preferences.reminderHour === h} onPress={() => setPreferences({ reminderHour: h })} />
            ))}
          </View>
        </View>
      </Card>

      <SectionHeader title="Your data" />
      <Card padded={false}>
        <Row
          title="Export backup"
          subtitle={`${subscriptions.length} subscriptions as JSON`}
          left={<Ionicons name="download-outline" size={20} color={c.accent} />}
          onPress={() => Share.share({ title: 'Renewly backup', message: exportData() })}
        />
        <Divider inset={48} />
        <Row title="Import backup" left={<Ionicons name="push-outline" size={20} color={c.accent} />} onPress={() => setShowImport((v) => !v)} />
        {showImport ? (
          <View style={{ padding: space.lg, paddingTop: 0, gap: space.sm }}>
            <Field label="Paste backup JSON" value={importText} onChangeText={setImportText} multiline style={{ minHeight: 100 }} />
            <Button
              title="Replace my data with this backup"
              kind="danger"
              disabled={!importText.trim()}
              onPress={() =>
                confirm('Replace data?', 'Your current subscriptions will be replaced by the backup.', () => {
                  try {
                    importData(importText);
                    setImportText('');
                    setShowImport(false);
                  } catch (e) {
                    Alert.alert('Import failed', e instanceof Error ? e.message : 'Invalid backup');
                  }
                })
              }
            />
          </View>
        ) : null}
        <Divider inset={48} />
        <Row
          title="Delete all data"
          destructive
          left={<Ionicons name="trash-outline" size={20} color={c.error} />}
          onPress={() => confirm('Delete all data?', 'This removes every subscription and setting from this device. It cannot be undone.', reset)}
        />
      </Card>

      <SectionHeader title="Privacy" />
      <Card style={{ gap: space.sm }}>
        <Text variant="subhead" muted>
          Renewly stores your subscriptions on this device only. It never asks for bank logins or card numbers, and nothing is
          uploaded. Cloud sync and account sign-in are planned and will be opt-in.
        </Text>
      </Card>

      <Text variant="footnote" muted style={{ textAlign: 'center' }}>
        Renewly 1.0.0
      </Text>
    </Screen>
  );
}
