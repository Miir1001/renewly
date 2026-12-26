import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Notice } from '../../components/settings/Notice';
import { SettingsGroup } from '../../components/settings/SettingsGroup';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { space } from '../../components/theme';
import { Button, Field, Screen } from '../../components/ui';
import { useRates } from '../../fx/FxProvider';
import { openPaywall } from '../../lib/nav';
import { useT } from '../../i18n';
import { useFeatureAccess } from '../../pro/ProProvider';
import { confirmAction, errorMessage } from '../../settings/dialogs';
import { exportFileName, reportHTML, subscriptionsCSV } from '../../settings/exportData';
import { sharePDF, shareTextFile, type ShareResult } from '../../settings/files';
import { useStore } from '../../state/store';

type Job = 'csv' | 'pdf' | 'json';

/** Export (CSV free, PDF report Pro), JSON backup and restore, and deleting all data. */
export default function DataSettings() {
  const { t } = useT();
  const { subscriptions, preferences, today, exportData, importData, reset, account } = useStore();
  const { rates } = useRates();
  const canUse = useFeatureAccess();
  const [job, setJob] = useState<Job | null>(null);
  const [result, setResult] = useState<{ tone: 'success' | 'error'; title: string; body?: string } | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');

  const run = async (kind: Job, work: () => Promise<ShareResult>, done: string) => {
    setJob(kind);
    setResult(null);
    try {
      const res = await work();
      setResult(res.ok ? { tone: 'success', title: done } : { tone: 'error', title: 'Export failed', body: res.message });
    } catch (e) {
      setResult({ tone: 'error', title: 'Export failed', body: errorMessage(e) });
    } finally {
      setJob(null);
    }
  };

  const empty = subscriptions.length === 0;
  const count = `${subscriptions.length} subscription${subscriptions.length === 1 ? '' : 's'}`;
  const pdfAllowed = canUse('report_export');

  const restore = async () => {
    const ok = await confirmAction('Replace your data?', 'Your current subscriptions are replaced by the ones in this backup.', 'Replace', t('common.cancel'));
    if (!ok) return;
    try {
      importData(importText);
      setImportText('');
      setShowImport(false);
      setResult({ tone: 'success', title: 'Backup restored' });
    } catch (e) {
      setResult({ tone: 'error', title: 'Couldn’t restore backup', body: e instanceof Error ? e.message : 'This isn’t a Renewly backup.' });
    }
  };

  const deleteAll = async () => {
    const ok = await confirmAction(
      'Delete all subscriptions?',
      account
        ? 'This removes every subscription from this device and from your account. It can’t be undone.'
        : 'This removes every subscription from this device. It can’t be undone.',
      'Delete',
      t('common.cancel'),
    );
    if (!ok) return;
    reset();
    setResult({ tone: 'success', title: 'All subscriptions deleted' });
  };

  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: t('row.export') }} />
      {result ? <Notice tone={result.tone} title={result.title} body={result.body} /> : null}
      {empty ? <Notice title="Nothing to export yet" body="Add a subscription first. Exports include everything you track." /> : null}

      <SettingsGroup title="Export" footer="Amounts stay in each subscription’s own currency. The report totals use your default currency.">
        <SettingsRow
          icon="grid"
          tone="green"
          title="Spreadsheet (CSV)"
          subtitle={`${count} · opens in Excel, Numbers or Google Sheets`}
          chevron={false}
          loading={job === 'csv'}
          onPress={
            empty
              ? undefined
              : () =>
                  run('csv', () => shareTextFile(exportFileName('subscriptions', today, 'csv'), subscriptionsCSV(subscriptions), 'text/csv', 'public.comma-separated-values-text'), 'CSV ready')
          }
        />
        <SettingsRow
          icon="document"
          tone="red"
          title="Spending report (PDF)"
          subtitle={pdfAllowed ? 'Totals, forecast and every active subscription' : 'Renewly Pro'}
          value={pdfAllowed ? undefined : 'PRO'}
          chevron={!pdfAllowed}
          loading={job === 'pdf'}
          onPress={
            !pdfAllowed
              ? () => openPaywall('report_export')
              : empty
                ? undefined
                : () =>
                    run(
                      'pdf',
                      () => sharePDF(exportFileName('report', today, 'pdf'), reportHTML(subscriptions, preferences.currency, today, preferences.name, rates)),
                      'Report ready',
                    )
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Backup" footer="A backup file holds your subscriptions and settings. Restore it on any device.">
        <SettingsRow
          icon="archive"
          tone="blue"
          title="Save backup (JSON)"
          chevron={false}
          loading={job === 'json'}
          onPress={() => run('json', () => shareTextFile(exportFileName('backup', today, 'json'), exportData(), 'application/json', 'public.json'), 'Backup ready')}
        />
        <SettingsRow icon="push" tone="gray" title="Restore from backup" chevron={false} onPress={() => setShowImport((v) => !v)} />
      </SettingsGroup>
      {showImport ? (
        <View style={{ gap: space.sm }}>
          <Field
            label="Paste the backup’s contents"
            value={importText}
            onChangeText={setImportText}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            style={{ minHeight: 120 }}
          />
          <Button title="Replace my data with this backup" kind="danger" disabled={!importText.trim()} onPress={restore} />
        </View>
      ) : null}

      <SettingsGroup>
        <SettingsRow icon="trash" destructive title="Delete all subscriptions" chevron={false} onPress={empty ? undefined : deleteAll} />
      </SettingsGroup>
    </Screen>
  );
}
