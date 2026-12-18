import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, Share, Switch, View } from 'react-native';

import { space, useTheme } from '../../components/theme';
import { Badge, Card, Chip, Divider, Field, LargeTitle, Row, Screen, SectionHeader, Segmented, Text, Button } from '../../components/ui';
import { requestNotificationPermission } from '../../lib/notifications';
import { REMINDER_OPTIONS } from '../../lib/reminders';
import { CURRENCIES } from '../../lib/money';
import { formatSyncTime } from '../../lib/dates';
import { type AppearancePreference, FREE_SUBSCRIPTION_LIMIT } from '../../lib/types';
import { describeStatus } from '../../pro/plans';
import { usePro } from '../../pro/ProProvider';
import { isSyncConfigured } from '../../sync/supabase';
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
  const { preferences, setPreferences, exportData, importData, reset, subscriptions, account, syncStatus, pendingChanges, heldBack, syncNow, signOut, deleteAccount } = useStore();
  const pro = usePro();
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
          {pro.status.active ? <Badge label="PRO" tone="success" /> : <Badge label="FREE" tone="neutral" />}
        </View>
        {!pro.status.active ? <Button title="Upgrade" kind="secondary" onPress={() => router.push('/pro')} /> : null}
      </Card>

      {pro.available ? (
        <>
          <SectionHeader title="Renewly Pro" />
          <Card padded={false}>
            {pro.status.active ? (
              <>
                <Row
                  title={pro.status.billingIssue ? 'Payment problem' : 'Pro is active'}
                  subtitle={
                    pro.status.billingIssue
                      ? 'The store couldn’t renew your subscription. Update your payment method to keep Pro.'
                      : describeStatus(pro.status)
                  }
                  left={
                    <Ionicons
                      name={pro.status.billingIssue ? 'alert-circle-outline' : 'star-outline'}
                      size={22}
                      color={pro.status.billingIssue ? c.warning : c.accent}
                    />
                  }
                  chevron
                  onPress={() => router.push('/pro')}
                />
                <Divider inset={50} />
                <Row
                  title="Manage subscription"
                  left={<Ionicons name="card-outline" size={20} color={c.accent} />}
                  onPress={() => pro.manage()}
                />
              </>
            ) : (
              <Row
                title="Restore purchases"
                subtitle="Already subscribed on another device? Unlock Pro here."
                left={<Ionicons name="refresh-outline" size={20} color={c.accent} />}
                onPress={async () => {
                  const res = await pro.restore();
                  const title = res.ok ? (res.active ? 'Pro restored' : 'Nothing to restore') : 'Couldn’t restore';
                  const msg = res.ok
                    ? res.active
                      ? 'Renewly Pro is unlocked on this device.'
                      : 'No Renewly Pro subscription was found for this store account.'
                    : (res.message ?? 'Please try again.');
                  if (Platform.OS === 'web') window.alert(`${title}\n\n${msg}`);
                  else Alert.alert(title, msg);
                }}
              />
            )}
          </Card>
        </>
      ) : null}

      <Field
        label="Name (optional)"
        value={preferences.name ?? ''}
        onChangeText={(name) => setPreferences({ name })}
        placeholder="What should we call you?"
        autoCapitalize="words"
      />

      {isSyncConfigured ? (
        <>
          <SectionHeader title="Account & sync" />
          <Card padded={false}>
            {account ? (
              <>
                <Row
                  title={account.email ?? 'Signed in'}
                  subtitle={
                    syncStatus.state === 'syncing'
                      ? 'Syncing…'
                      : syncStatus.state === 'error'
                        ? `Couldn’t sync: ${syncStatus.message}`
                        : syncStatus.state === 'idle' && syncStatus.lastSyncedAt
                          ? `Synced ${formatSyncTime(syncStatus.lastSyncedAt)}${pendingChanges ? ` · ${pendingChanges} change${pendingChanges === 1 ? '' : 's'} waiting` : ''}`
                          : 'Waiting to sync'
                  }
                  left={
                    <Ionicons
                      name={syncStatus.state === 'error' ? 'cloud-offline-outline' : 'cloud-done-outline'}
                      size={22}
                      color={syncStatus.state === 'error' ? c.warning : c.success}
                    />
                  }
                />
                {heldBack ? (
                  <>
                    <Divider inset={50} />
                    <Row
                      title={`${heldBack} ${heldBack === 1 ? 'subscription isn’t' : 'subscriptions aren’t'} backed up`}
                      subtitle={
                        pro.status.active
                          ? 'Confirming your Pro purchase with your account. They’ll upload in a moment.'
                          : `Your account is on the free plan, which keeps ${FREE_SUBSCRIPTION_LIMIT} active subscriptions. Upgrade to Pro to back up the rest; they stay on this device meanwhile.`
                      }
                      left={<Ionicons name="alert-circle-outline" size={22} color={c.warning} />}
                      chevron={!pro.status.active}
                      onPress={pro.status.active ? syncNow : () => router.push('/pro')}
                    />
                  </>
                ) : null}
                <Divider inset={50} />
                <Row title="Sync now" left={<Ionicons name="sync-outline" size={20} color={c.accent} />} onPress={syncNow} />
                <Divider inset={50} />
                <Row
                  title="Sign out"
                  subtitle="Your data stays in your account and is removed from this device."
                  left={<Ionicons name="log-out-outline" size={20} color={c.accent} />}
                  onPress={() =>
                    confirm('Sign out?', 'Your subscriptions stay in your account and are removed from this device.', () =>
                      signOut().catch((e) => Alert.alert('Could not sign out', e instanceof Error ? e.message : String(e))),
                    )
                  }
                />
              </>
            ) : (
              <Row
                title="Sign in to sync"
                subtitle="Back up your subscriptions and use them on all your devices."
                left={<Ionicons name="cloud-upload-outline" size={22} color={c.accent} />}
                chevron
                onPress={() => router.push('/account')}
              />
            )}
          </Card>
        </>
      ) : null}

      <SectionHeader title="Preferences" />
      <Card padded={false}>
        <View style={{ padding: space.lg, gap: space.sm }}>
          <Text variant="body">Appearance</Text>
          <Segmented<AppearancePreference>
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            value={preferences.appearance ?? 'system'}
            onChange={(appearance) => setPreferences({ appearance })}
          />
          <Text variant="footnote" muted>
            {(preferences.appearance ?? 'system') === 'system' ? 'Follows your phone’s light or dark setting.' : 'Always uses this look, whatever your phone is set to.'}
          </Text>
        </View>
        <Divider />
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
          onPress={() =>
            confirm(
              'Delete all subscriptions?',
              account
                ? 'This removes every subscription from this device and from your account. It cannot be undone.'
                : 'This removes every subscription and setting from this device. It cannot be undone.',
              reset,
            )
          }
        />
        {account ? (
          <>
            <Divider inset={48} />
            <Row
              title="Delete account"
              subtitle="Permanently deletes your account and everything synced to it."
              destructive
              left={<Ionicons name="person-remove-outline" size={20} color={c.error} />}
              onPress={() =>
                confirm(
                  'Delete your account?',
                  `Your account and all synced data are deleted permanently. This cannot be undone.${
                    pro.status.active ? ' Deleting your account doesn’t cancel Renewly Pro: cancel it in your store account settings.' : ''
                  }${account.apple && Platform.OS === 'ios' ? ' Apple will then ask you to confirm, so Renewly can unlink your Apple Account.' : ''}`,
                  () =>
                    deleteAccount().catch((e) => Alert.alert('Could not delete account', e instanceof Error ? e.message : String(e))),
                )
              }
            />
          </>
        ) : null}
      </Card>

      <SectionHeader title="Privacy" />
      <Card style={{ gap: space.sm }}>
        <Text variant="subhead" muted>
          {account
            ? 'Your subscriptions are stored on this device and in your Renewly account, which only you can read. Renewly never asks for bank logins or card numbers.'
            : 'Your subscriptions are stored on this device only. Renewly never asks for bank logins or card numbers. Cloud sync is optional and needs sign-in.'}
        </Text>
      </Card>

      <Text variant="footnote" muted style={{ textAlign: 'center' }}>
        Renewly 1.0.0
      </Text>
    </Screen>
  );
}
