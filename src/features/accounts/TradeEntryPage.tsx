import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAccountsStore } from '../../store/accounts';
import { useAppStore } from '../../store/app';
import { Button, Select } from '../../components/ui';
import { ManualLedger } from './ManualLedger';

export function TradeEntryPage() {
  const { t } = useTranslation();
  const snapshot = useAccountsStore(s => s.snapshot), status = useAccountsStore(s => s.status);
  const [accountId, setAccountId] = useState(useAccountsStore.getState().selectedId ?? '');
  useEffect(() => { void useAccountsStore.getState().load(); }, []);
  const accounts = snapshot?.accounts.filter(a => a.source === 'manual') ?? [];
  const account = accounts.find(a => a.id === accountId) ?? accounts[0];
  return <section className="space-y-5" data-testid="trade-entry-page">
    {status === 'loading' && <p role="status">{t('quickTrade.loading')}</p>}
    {status === 'error' && <Button onClick={() => void useAccountsStore.getState().load()}>{t('quickTrade.failed')}</Button>}
    {status === 'ready' && !account && <Button onClick={() => useAppStore.getState().setPage('accounts')}>{t('quickTrade.empty')}</Button>}
    {account && <><label className="block max-w-sm space-y-2 text-xs text-muted"><span>{t('quickTrade.account')}</span><Select aria-label={t('quickTrade.account')} value={account.id} onChange={e => setAccountId(e.target.value)}>{accounts.map(a => <option key={a.id} value={a.id}>{a.name} · {(a.currentBalanceMinor / 100).toFixed(2)} {a.currency}</option>)}</Select></label><ManualLedger key={account.id} account={account} compact /></>}
  </section>;
}
