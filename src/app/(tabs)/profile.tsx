import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { OptionSheet } from '../../components/settings/OptionSheet';
import { ProfileSection } from '../../components/settings/ProfileSection';
import { SettingsGroup } from '../../components/settings/SettingsGroup';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { space } from '../../components/theme';
import { LargeTitle, Screen, Text } from '../../components/ui';
import { formatSyncTime } from '../../lib/dates';
import { CURRENCIES } from '../../lib/money';
import { openPaywall } from '../../lib/nav';
import { FREE_SUBSCRIPTION_LIMIT, type AppearancePreference, type LanguagePreference } from '../../lib/types';
import { LANGUAGES, useT, type StringKey } from '../../i18n';
import { usePro } from '../../pro/ProProvider';
import { loadAccountDetails } from '../../settings/account';
import { confirmAction, errorMessage, notify } from '../../settings/dialogs';
import { openLegal, SUPPORT_EMAIL, supportMailto } from '../../settings/links';
import { isSyncConfigured } from '../../sync/supabase';
import { useStore, type SyncStatus } from '../../state/store';

const VERSION = Constants.expoConfig?.version ?? '1.0.0';

type Sheet = 'appearance' | 'language' | 'currency' | null;

function syncSummary(s: SyncStatus, t: ReturnType<typeof useT>['t'], heldBack: number): string {
  if (s.state === 'syncing') return t('sync.syncing');
  if (s.state === 'error') return t('sync.error');
  if (heldBack) return t('sync.heldBack', { n: String(heldBack) });
  if (s.state === 'idle' && s.lastSyncedAt) return t('sync.synced', { time: formatSyncTime(s.lastSyncedAt) });
  return t('sync.waiting');
}

/** Settings: profile, account, preferences, billing, privacy and support. */
export default function SettingsScreen() {
  const { t } = useT();
  const { preferences, setPreferences, account, syncStatus, heldBack, signOut, deleteAccount } = useStore();
  const pro = usePro();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [avatar, setAvatar] = useState<{ userId: string; url: string | null } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [busy, setBusy] = useState<'logout' | 'delete' | null>(null);

  const userId = account?.userId ?? null;
  useEffect(() => {
    if (!userId) return;
    let live = true;
    loadAccountDetails()
      .then((d) => live && setAvatar({ userId, url: d?.avatarUrl ?? null }))
      .catch(() => live && setAvatar({ userId, url: null }));
    return () => {
      live = false;
    };
  }, [userId]);
  // Only the signed-in account's picture, never a previous one's.
  const avatarUrl = avatar && avatar.userId === userId ? avatar.url : null;

  const appearance = preferences.appearance ?? 'system';
  const language = preferences.language ?? 'system';
  const appearanceLabel = t(`appearance.${appearance}` as StringKey);
  const languageLabel = language === 'system' ? t('language.system') : (LANGUAGES.find((l) => l.code === language)?.name ?? language);
  const hour = `${String(preferences.reminderHour).padStart(2, '0')}:00`;

  const restore = useCallback(async () => {
    setRestoring(true);
    try {
      const res = await pro.restore();
      if (!res.ok) notify(t('restore.failed'), res.message ?? undefined);
      else if (res.active) notify(t('restore.restored'), t('restore.done'));
      else notify(t('restore.nothing'), t('restore.none'));
    } finally {
      setRestoring(false);
    }
  }, [pro, t]);

  const logOut = useCallback(async () => {
    if (!(await confirmAction(t('logout.title'), t('logout.body'), t('row.logout'), t('common.cancel')))) return;
    setBusy('logout');
    try {
      await signOut();
    } catch (e) {
      notify(t('logout.failed'), errorMessage(e));
    } finally {
      setBusy(null);
    }
  }, [signOut, t]);

  const removeAccount = useCallback(async () => {
    const body = [t('delete.body'), pro.status.active ? t('delete.pro') : '', account?.apple && Platform.OS === 'ios' ? t('delete.apple') : '']
      .filter(Boolean)
      .join(' ');
    if (!(await confirmAction(t('delete.title'), body, t('delete.confirm'), t('common.cancel')))) return;
    setBusy('delete');
    try {
      await deleteAccount();
    } catch (e) {
      notify(t('delete.failed'), errorMessage(e));
    } finally {
      setBusy(null);
    }
  }, [account, deleteAccount, pro.status.active, t]);

  const openLink = (url: string) => Linking.openURL(url).catch((e) => notify(t('link.failed'), errorMessage(e)));

  const name = preferences.name?.trim() || t('profile.fallbackName');
  const proSubtitle = !pro.available
    ? t('pro.notAvailable')
    : pro.status.active
      ? pro.status.billingIssue
        ? t('pro.billingIssue')
        : pro.status.expiresAt
          ? t(pro.status.trial ? 'pro.trialEnds' : pro.status.willRenew ? 'pro.renews' : 'pro.ends', {
              date: new Date(pro.status.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
            })
          : t('pro.lifetime')
      : t('pro.freePlan', { n: FREE_SUBSCRIPTION_LIMIT });

  return (
    <Screen>
      <LargeTitle title={t('settings.title')} />

      <ProfileSection
        name={name}
        email={account?.email ?? (account ? t('profile.signedIn') : t('profile.localOnly'))}
        avatarUrl={avatarUrl}
        pro={pro.status.active}
        planLabel={pro.status.active ? t('plan.pro') : t('plan.free')}
        editLabel={t('profile.edit')}
        onEdit={() => router.push('/settings/personal')}
      />

      <SettingsGroup title={t('group.account')}>
        <SettingsRow icon="person" tone="blue" title={t('row.personal')} onPress={() => router.push('/settings/personal')} />
        {account ? (
          <SettingsRow icon="shield-checkmark" tone="green" title={t('row.security')} onPress={() => router.push('/settings/security')} />
        ) : null}
        {isSyncConfigured ? (
          account ? (
            <SettingsRow
              icon={syncStatus.state === 'error' || heldBack ? 'cloud-offline' : 'cloud-done'}
              tone={syncStatus.state === 'error' || heldBack ? 'orange' : 'teal'}
              title={t('row.sync')}
              value={syncSummary(syncStatus, t, heldBack)}
              onPress={() => router.push('/settings/sync')}
            />
          ) : (
            <SettingsRow icon="cloud-upload" tone="teal" title={t('row.signIn')} subtitle={t('row.signIn.sub')} onPress={() => router.push('/account')} />
          )
        ) : null}
      </SettingsGroup>

      <SettingsGroup title={t('group.preferences')}>
        <SettingsRow
          icon="notifications"
          tone="red"
          title={t('row.notifications')}
          value={preferences.notificationsEnabled ? t('notifications.on', { time: hour }) : t('notifications.off')}
          onPress={() => router.push('/settings/notifications')}
        />
        <SettingsRow icon="cash" tone="green" title={t('row.currency')} value={preferences.currency} onPress={() => setSheet('currency')} />
        <SettingsRow icon="language" tone="blue" title={t('row.language')} value={languageLabel} onPress={() => setSheet('language')} />
        <SettingsRow icon="contrast" tone="gray" title={t('row.appearance')} value={appearanceLabel} onPress={() => setSheet('appearance')} />
      </SettingsGroup>

      <SettingsGroup title={t('group.billing')}>
        <SettingsRow
          icon="star"
          tone={pro.status.billingIssue ? 'orange' : 'purple'}
          title={t('row.pro')}
          subtitle={proSubtitle}
          value={pro.available ? (pro.status.active ? t('pro.manage.short') : t('pro.upgrade')) : undefined}
          onPress={pro.available ? () => (pro.status.active ? router.push('/settings/subscription') : openPaywall('general')) : undefined}
        />
        {pro.available ? (
          <SettingsRow icon="receipt" tone="gray" title={t('row.history')} onPress={() => router.push('/settings/history')} />
        ) : null}
        {pro.available ? (
          <SettingsRow icon="refresh" tone="blue" title={t('row.restore')} loading={restoring} chevron={false} onPress={restore} />
        ) : null}
      </SettingsGroup>

      <SettingsGroup title={t('group.privacy')}>
        <SettingsRow icon="hand-left" tone="blue" title={t('row.privacy')} onPress={() => router.push('/settings/privacy')} />
        <SettingsRow icon="link" tone="gray" title={t('row.connected')} onPress={() => router.push('/settings/connected')} />
        <SettingsRow icon="download" tone="green" title={t('row.export')} onPress={() => router.push('/settings/data')} />
        {SUPPORT_EMAIL ? (
          <SettingsRow
            icon="help-buoy"
            tone="orange"
            title={t('row.help')}
            external
            onPress={() => openLink(supportMailto(SUPPORT_EMAIL!, VERSION, Platform.OS))}
          />
        ) : null}
        <SettingsRow
          icon="document-text"
          tone="gray"
          title={t('row.terms')}
          onPress={() => openLegal('terms').catch((e) => notify(t('link.failed'), errorMessage(e)))}
        />
        <SettingsRow
          icon="lock-closed"
          tone="gray"
          title={t('row.privacyPolicy')}
          onPress={() => openLegal('privacy').catch((e) => notify(t('link.failed'), errorMessage(e)))}
        />
      </SettingsGroup>

      {account ? (
        <SettingsGroup>
          <SettingsRow icon="log-out" tone="gray" title={t('row.logout')} chevron={false} loading={busy === 'logout'} onPress={logOut} />
          <SettingsRow icon="trash" destructive title={t('row.delete')} chevron={false} loading={busy === 'delete'} onPress={removeAccount} />
        </SettingsGroup>
      ) : null}

      <View style={{ alignItems: 'center', gap: 2, paddingBottom: space.lg }}>
        <Text variant="footnote" muted>
          Renewly
        </Text>
        <Text variant="caption" muted>
          {t('common.version', { version: VERSION })}
        </Text>
      </View>

      <OptionSheet<AppearancePreference>
        visible={sheet === 'appearance'}
        title={t('row.appearance')}
        hint={t('appearance.hint')}
        options={(['system', 'light', 'dark'] as const).map((v) => ({ value: v, label: t(`appearance.${v}`) }))}
        value={appearance}
        onSelect={(v) => setPreferences({ appearance: v })}
        onClose={() => setSheet(null)}
        closeLabel={t('common.done')}
      />
      <OptionSheet<LanguagePreference>
        visible={sheet === 'language'}
        title={t('row.language')}
        hint={t('language.hint')}
        options={[{ value: 'system', label: t('language.system') }, ...LANGUAGES.map((l) => ({ value: l.code, label: l.name }))]}
        value={language}
        onSelect={(v) => setPreferences({ language: v })}
        onClose={() => setSheet(null)}
        closeLabel={t('common.done')}
      />
      <OptionSheet<string>
        visible={sheet === 'currency'}
        title={t('row.currency')}
        hint={t('currency.hint')}
        options={CURRENCIES.map((cur) => ({ value: cur.code, label: cur.code, detail: cur.name }))}
        value={preferences.currency}
        onSelect={(v) => setPreferences({ currency: v })}
        onClose={() => setSheet(null)}
        closeLabel={t('common.done')}
      />
    </Screen>
  );
}
