import { Button, Card, DataTable, Input, StatusPill } from '../../components/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccountDetails } from '../../../shared/accounts';
import { useAccountsStore } from '../../store/accounts';
import { useBrokerStore } from '../../store/broker';
import { inputStyle, secondaryButton } from './AccountForms';
import { BrokerError } from './BrokerDialogs';

export function BrokerPanel({ details, onConnect, onDisconnect, onImport }: {
  details: AccountDetails; onConnect(): void; onDisconnect(): void; onImport(): void;
}) {
  const { t, i18n } = useTranslation();
  const broker = useBrokerStore();
  const saving = useAccountsStore(state => state.saving);
  const account = details.account;
  const [interval, setInterval] = useState(String(account.syncIntervalMinutes));
  const [summary, setSummary] = useState<{ added: number; duplicates: number; warnings: number } | null>(null);
  useEffect(() => { setInterval(String(account.syncIntervalMinutes)); setSummary(null); }, [account.id, account.syncIntervalMinutes]);
  useEffect(() => { useBrokerStore.getState().clearError(); }, [account.id]);
  const money = (minor: number | null) => minor === null ? '—' : `${new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100)} ${account.currency}`;
  const busy = saving || broker.busy || account.syncStatus === 'syncing';
  const intervalMinutes = Number(interval);
  const validInterval = interval.trim() !== '' && Number.isInteger(intervalMinutes) && intervalMinutes >= 0 && intervalMinutes <= 1440;

  return <Card variant="hud" className="space-y-4 rounded-2xl border border-line bg-panel p-5" data-testid="broker-panel" aria-label={t('broker.title')}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="text-sm font-semibold">{t('broker.title')}</h3><p className="mt-1 text-xs text-muted">{t('broker.source')}: <span className="text-foreground">{t(`broker.sources.${account.source}`)}</span></p></div>
      <div className="flex flex-wrap gap-2">
        {!account.hasCredentials && <Button type="button" disabled={busy} className={secondaryButton} onClick={onConnect}>{t(account.source === 'mt5' ? 'broker.reconnect' : 'broker.connect')}</Button>}
        <Button type="button" disabled={busy} className={secondaryButton} onClick={onImport}>{t('broker.importTitle')}</Button>
      </div>
    </div>
    {account.source === 'mt5' && <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="break-all text-muted">{account.brokerLogin ?? '—'} · {account.brokerServer ?? '—'}</span><StatusPill data-testid="broker-sync-status" tone={account.syncStatus === 'error' ? 'loss' : account.syncStatus === 'synced' ? 'profit' : 'neutral'}>{t(`broker.status.${account.syncStatus}`)}</StatusPill></div>
      <div className="grid grid-cols-2 gap-4 rounded-xl border border-line bg-canvas/40 p-4"><div><p className="text-[11px] text-muted">{t('broker.balance')}</p><p className="mt-1 break-words text-lg font-semibold tabular-nums">{money(account.brokerBalanceMinor)}</p></div><div><p className="text-[11px] text-muted">{t('broker.equity')}</p><p className="mt-1 break-words text-lg font-semibold tabular-nums">{money(account.brokerEquityMinor)}</p></div></div>
      <p className="text-xs leading-5 text-muted">{t('broker.snapshotNote')} {t('broker.lastSync')}: {account.lastSyncedAt ? new Date(account.lastSyncedAt).toLocaleString(i18n.language) : t('broker.neverSynced')}</p>
      <BrokerError error={account.syncError} />
      {account.syncWarnings.length > 0 && <div className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs leading-5 text-warning"><p className="font-medium">{t('broker.syncWarnings', { count: account.syncWarnings.length })}</p><ul className="mt-2 max-h-36 list-disc space-y-1 overflow-auto break-words pl-4">{account.syncWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
      {account.hasCredentials && <>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-48 flex-1"><label htmlFor="broker-sync-interval" className="block text-xs text-muted">{t('broker.interval')}</label><div className="flex items-center gap-2"><Input id="broker-sync-interval" type="number" min="0" max="1440" step="1" disabled={busy} value={interval} onChange={event => setInterval(event.target.value)} className={`${inputStyle} max-w-24`} /><Button type="button" disabled={busy || !validInterval || intervalMinutes === account.syncIntervalMinutes} className={`${secondaryButton} mt-2`} onClick={async () => { await broker.run(() => window.desktop.invoke('broker:interval', { id: account.id, minutes: intervalMinutes }), value => useAccountsStore.getState().applyExternalDetails(value)); }}>{t('broker.saveInterval')}</Button></div></div>
          <Button type="button" disabled={busy} className={secondaryButton} onClick={async () => {
            const result = await broker.run(() => window.desktop.invoke('broker:sync', { id: account.id }), value => useAccountsStore.getState().applyExternalDetails(value.details));
            if (result) setSummary({ added: result.added, duplicates: result.duplicates, warnings: result.warnings.length });
          }}>{t(busy ? 'broker.working' : 'broker.syncNow')}</Button>
          <Button type="button" disabled={busy} className={`${secondaryButton} hover:text-loss`} onClick={onDisconnect}>{t('broker.disconnect')}</Button>
        </div>
        <p className="text-[11px] leading-5 text-muted">{t('broker.intervalHint')}</p>
      </>}
    </>}
    <BrokerError error={broker.error} />
    {summary && <p role="status" className="text-xs leading-5 text-accent">{t('broker.syncSummary', summary)}</p>}
    {(account.source !== 'manual' || details.needsReviewCount > 0) && <p data-testid="broker-needs-review" className="rounded-lg border border-warning/15 bg-warning/5 px-3 py-2 text-xs text-warning">{t('broker.needsReview', { count: details.needsReviewCount })}</p>}
    {account.source === 'mt5' && <div className="border-t border-line pt-4">
      <h4 className="text-xs font-medium">{t('broker.positions')} <span className="ml-1 text-muted">{details.positions.length}</span></h4>
      {details.positions.length === 0 ? <p className="mt-3 text-xs leading-5 text-muted">{t('broker.noPositions')}</p> : <div className="mt-3 overflow-x-auto"><DataTable compact className="w-full text-left text-xs"><thead className="text-[10px] text-muted"><tr><th className="pb-3 pr-3">{t('broker.symbol')}</th><th className="pb-3 pr-3">{t('broker.side')}</th><th className="pb-3 pr-3">{t('broker.volume')}</th><th className="pb-3 pr-3">{t('broker.openPrice')}</th><th className="pb-3 text-right">{t('broker.pnl')}</th></tr></thead><tbody className="divide-y divide-line">{details.positions.map(position => <tr key={position.ticket}><td className="py-3 pr-3">{position.symbol}<span className="mt-1 block text-[10px] text-muted">#{position.ticket}</span></td><td className="py-3 pr-3">{t(position.type === 0 ? 'broker.buy' : 'broker.sell')}</td><td className="py-3 pr-3 tabular-nums">{position.volume}</td><td className="py-3 pr-3 tabular-nums">{position.price_open}</td><td className="whitespace-nowrap py-3 text-right tabular-nums">{new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(position.profit + position.swap)} {account.currency}</td></tr>)}</tbody></DataTable></div>}
    </div>}
  </Card>;
}
