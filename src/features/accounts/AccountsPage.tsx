import { Check } from 'lucide-react';
import { PropPanel } from './PropPanel';
import { Button, Card, DataTable, StatusPill, Sparkline, Skeleton } from '../../components/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AccountDetails, AccountType, CashTransaction } from '../../../shared/accounts';
import { useAccountsStore } from '../../store/accounts';
import { useBrokerStore } from '../../store/broker';
import { AccountForm, DeleteConfirmation, TransactionForm, primaryButton, secondaryButton } from './AccountForms';
import { BrokerConnectDialog, BrokerDisconnectDialog, StatementImportDialog } from './BrokerDialogs';
import { BrokerPanel } from './BrokerPanel';
import { BrandLogo } from './BrandLogo';
import { ManualLedger } from './ManualLedger';

type Editor = { kind: 'createAccount' | 'createProp' } | { kind: 'connectBroker'; details?: AccountDetails } | { kind: 'editAccount' | 'deleteAccount' | 'disconnectBroker' | 'importStatement'; details: AccountDetails } | { kind: 'addTransaction' | 'editTransaction' | 'deleteTransaction'; details: AccountDetails; transaction?: CashTransaction };

function Badge({ type }: { type: AccountType }) {
  const { t } = useTranslation();
  return <StatusPill tone={type === 'real' ? 'accent' : 'purple'}>{t(`accounts.${type}`)}</StatusPill>;
}

export function AccountsPage() {
  const { t, i18n } = useTranslation();
  const state = useAccountsStore();
  const [editor, setEditor] = useState<Editor | null>(null);
  useEffect(() => { if (useAccountsStore.getState().status === 'idle') void useAccountsStore.getState().load(); }, []);
  useEffect(() => {
    if (editor) return;
    const timer = window.setInterval(() => {
      const accounts = useAccountsStore.getState();
      if (accounts.snapshot?.accounts.some(item => item.hasCredentials)) void accounts.refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [editor]);
  const number = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (minor: number, currency: string) => `${number.format(minor / 100)} ${currency}`;
  const date = (iso: string | number) => new Date(iso).toLocaleDateString(i18n.language, { day: '2-digit', month: 'short' });
  function open(editorState: Editor) { state.clearWriteError(); useBrokerStore.getState().clearError(); setEditor(editorState); }
  const details = state.details;
  const account = details?.account;
  const accountList = state.snapshot?.accounts.filter(item => item.type === state.type) ?? [];
  const chartData = details?.equity.map(point => ({ ...point, timestamp: new Date(point.at).getTime(), balance: point.balanceMinor / 100 })) ?? [];
  const busy = state.saving || state.status === 'loading' || account?.syncStatus === 'syncing';

  return <section data-testid="accounts-page" className="mt-7 space-y-6" aria-label={t('navigation.accounts')}>
    <div className="accounts-toolbar">
      <p className="max-w-md text-xs leading-5 text-muted">{t('accounts.currencyTotalsNote')}</p>
      <div className="accounts-toolbar-actions"><Button type="button" data-testid="create-prop-account" disabled={busy || state.status==='error'} onClick={()=>open({kind:'createProp'})}>+ {t('prop.title')}</Button>
      <Button variant="primary" type="button" disabled={busy || state.status === 'error'} onClick={() => open({ kind: 'createAccount' })} className={primaryButton}>+ {t('accounts.createAccount')}</Button></div>
    </div>
    {state.status === 'loading' && <div role="status" className="space-y-3"><span className="sr-only">{t('accounts.loading')}</span><Skeleton className="!h-5 !w-44" /><Skeleton className="!h-24" /></div>}
    {state.status === 'error' && <div role="alert" className="flex items-center justify-between gap-4 rounded-xl border border-loss/20 bg-loss/5 p-4 text-sm text-loss"><span>{t('accounts.loadError')}</span><Button type="button" onClick={() => void state.load()} className={secondaryButton}>{t('accounts.retry')}</Button></div>}
    {state.snapshot && <>
      <div className="grid gap-4 sm:grid-cols-2" aria-label={t('accounts.totals')}>
        {(['real', 'demo'] as const).map(type => {
          const totals = state.snapshot!.totals.filter(total => total.type === type);
          return <Card variant="hud" key={type} data-testid={`totals-${type}`} className="rounded-2xl border border-line bg-panel p-5">
            <div className="flex items-center justify-between gap-3"><h2 className="text-xs font-medium text-muted">{t('accounts.totalBalance')}</h2><Badge type={type} /></div>
            {totals.length ? <div className="mt-4 space-y-3">{totals.map(total => <div key={total.currency}><p className="break-words text-[32px] font-semibold tracking-tight tabular-nums">{money(total.currentBalanceMinor, total.currency)}</p><p className="mt-1 text-[11px] text-muted">{t('accounts.accountCount', { count: total.count })}</p></div>)}</div> : <p className="mt-4 text-sm text-muted">{t('accounts.noAccounts')}</p>}
          </Card>;
        })}
      </div>
      <div className="prism-segmented" role="tablist" aria-label={t('accounts.type')}>
        {(['real', 'demo'] as const).map(type => <Button variant="ghost" type="button" role="tab" id={`accounts-tab-${type}`} aria-selected={state.type === type} aria-controls="accounts-panel" tabIndex={state.type === type ? 0 : -1} key={type} disabled={busy} onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); const next = type === 'real' ? 'demo' : 'real'; state.setType(next); document.getElementById(`accounts-tab-${next}`)?.focus(); } }} onClick={() => state.setType(type)} className={`prism-segment !border-transparent px-4 py-2 text-sm ${state.type === type ? '!bg-accent !text-accent-contrast' : 'border-transparent text-muted hover:text-foreground'} disabled:opacity-40`}>{t(`accounts.${type}Accounts`)} <span className="ml-1.5 text-xs">{state.snapshot!.accounts.filter(item => item.type === type).length}</span></Button>)}
      </div>
      <div id="accounts-panel" role="tabpanel" aria-labelledby={`accounts-tab-${state.type}`}>
        {!accountList.length ? <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-line p-8 text-center"><Badge type={state.type} /><h2 className="mt-4 text-lg font-medium">{t('accounts.emptyTitle')}</h2><p className="mt-2 max-w-md text-sm leading-6 text-muted">{t('accounts.emptyDescription')}</p><Button type="button" disabled={busy} onClick={() => open({ kind: 'createAccount' })} className={`${secondaryButton} mt-5`}>{t('accounts.createAccount')}</Button></div> : <div className="grid items-start gap-5 xl:grid-cols-[220px_minmax(0,1fr)]">
          <div className="account-picker" aria-label={t('accounts.accountList')}>
            {accountList.map(item => <button key={item.id} type="button" data-testid="account-choice" disabled={busy} aria-pressed={item.id === state.selectedId} onClick={() => void state.select(item.id)} className="account-choice">
              <span className="account-choice-header"><BrandLogo compact brand={/binance/i.test(item.broker) ? 'binance' : /bybit/i.test(item.broker) ? 'bybit' : 'broker'}/><span className="account-choice-identity"><span className="account-choice-name">{item.name}</span><span className="account-choice-broker">{item.broker || item.currency}</span></span><span className="account-choice-check" aria-hidden="true">{item.id === state.selectedId && <Check size={11}/>}</span></span>
              <span className="account-choice-value"><strong>{number.format(item.currentBalanceMinor / 100)}</strong><small>{item.currency}</small></span>
              <span className="account-choice-footer"><Badge type={item.type}/>{item.isProp && <StatusPill>{t('prop.title')}</StatusPill>}{item.source !== 'manual' && <StatusPill tone={item.syncStatus === 'error' ? 'loss' : item.syncStatus === 'synced' ? 'profit' : 'neutral'}>{t(`broker.status.${item.syncStatus}`)}</StatusPill>}</span>
            </button>)}

          </div>
          <div className="min-w-0 space-y-5" aria-busy={state.detailStatus === 'loading'}>
            {state.detailStatus === 'loading' && <p role="status" className="p-6 text-sm text-muted">{t('accounts.loading')}</p>}
            {state.detailStatus === 'error' && <div role="alert" className="rounded-xl border border-loss/20 p-5 text-sm text-loss"><p>{t('accounts.loadError')}</p><Button type="button" className={`${secondaryButton} mt-3`} onClick={() => { if (state.selectedId) void state.select(state.selectedId); }}>{t('accounts.retry')}</Button></div>}
            {details && account && <>
              <Card variant="hud" className="rounded-2xl border border-line bg-panel p-5">
                <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><h2 className="break-words text-lg font-semibold">{account.name}</h2><Badge type={account.type} /></div><p className="mt-1 break-words text-xs text-muted">{account.broker} · {account.currency}</p></div><div className="flex gap-2"><Button type="button" disabled={busy} className={secondaryButton} onClick={() => open({ kind: 'editAccount', details })}>{t('accounts.edit')}</Button><Button type="button" disabled={busy} className={`${secondaryButton} hover:text-loss`} onClick={() => open({ kind: 'deleteAccount', details })}>{t('accounts.delete')}</Button></div></div>
                <p className="mt-6 text-xs text-muted">{t('accounts.currentBalance')}</p><p data-testid="balance-value" className="mt-1 break-words text-[40px] font-semibold tracking-tight tabular-nums">{money(account.currentBalanceMinor, account.currency)}</p>
                <div className="mt-3 max-w-sm"><Sparkline data={chartData.map(point => point.balance)} height={48} label={t('accounts.equityCurve')} /></div>
                <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-line pt-5">{([
                  ['startingBalance', account.startingBalanceMinor], ['deposits', account.depositsMinor], ['withdrawals', account.withdrawalsMinor], ['closedPnl', account.closedPnlMinor],
                ] as const).map(([key, value]) => <div key={key}><dt className="text-[11px] text-muted">{t(`accounts.${key}`)}</dt><dd className="mt-1 break-words text-sm tabular-nums">{money(value, account.currency)}</dd></div>)}</dl>
              </Card>
              {account.source === 'manual' && <><PropPanel key={'prop-'+account.id} account={account}/><ManualLedger key={account.id} account={account} /></>}
              {!account.isProp&&<details open={account.source !== 'manual'} className="compact-info"><summary>{t('entryUpdate.connections')}</summary><BrokerPanel details={details} onConnect={() => open({ kind: 'connectBroker', details })} onDisconnect={() => open({ kind: 'disconnectBroker', details })} onImport={() => open({ kind: 'importStatement', details })} /></details>}
              <Card variant="hud" className="rounded-2xl border border-line bg-panel p-5">
                <h3 className="text-sm font-semibold">{t('accounts.equityCurve')}</h3><p className="mt-1.5 text-xs leading-5 text-muted">{t('accounts.equityNote')}</p>
                <div className="mt-5 h-56 min-w-0" role="img" aria-label={t('accounts.chartDescription', { opening: money(account.startingBalanceMinor, account.currency), balance: money(account.currentBalanceMinor, account.currency) })}>
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
                      <defs><linearGradient id="account-equity-gradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.22} /><stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0.01} /></linearGradient></defs>
                      <CartesianGrid stroke="var(--color-line)" vertical={false} strokeDasharray="3 5" />
                      <XAxis dataKey="timestamp" type="number" domain={['dataMin', 'dataMax']} tickFormatter={date} tick={{ fill: 'var(--color-secondary)', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={45} />
                      <YAxis width={65} tick={{ fill: 'var(--color-secondary)', fontSize: 10 }} tickFormatter={value => new Intl.NumberFormat(i18n.language, { notation: 'compact', maximumFractionDigits: 1 }).format(Number(value))} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
                      <Tooltip contentStyle={{ background: 'var(--color-panel)', border: '1px solid var(--color-line)', borderRadius: 10, fontSize: 12 }} labelFormatter={value => new Date(Number(value)).toLocaleString(i18n.language)} formatter={value => [`${number.format(Number(value))} ${account.currency}`, t('accounts.currentBalance')]} />
                      <Area type="stepAfter" dataKey="balance" stroke="var(--color-accent)" strokeWidth={2} fill="url(#account-equity-gradient)" dot={chartData.length === 1 ? { r: 4, fill: 'var(--color-accent)' } : false} isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <Card variant="hud" className="overflow-hidden rounded-2xl border border-line bg-panel">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4"><h3 className="text-sm font-semibold">{t('accounts.cashTransactions')}</h3><Button type="button" disabled={busy || account.source === 'mt5'} className={secondaryButton} onClick={() => open({ kind: 'addTransaction', details })}>+ {t('accounts.addTransaction')}</Button></div>
                {account.source === 'mt5' && <p className="border-b border-line px-5 py-3 text-xs leading-5 text-muted">{t('broker.cashLocked')}</p>}
                {!details.transactions.length ? <p className="px-5 py-8 text-sm text-muted">{t('accounts.noTransactions')}</p> : <div className="overflow-x-auto"><DataTable compact className="w-full text-left text-xs"><thead className="border-b border-line text-[10px] text-muted"><tr><th scope="col" className="px-5 py-3 font-medium">{t('accounts.date')}</th><th scope="col" className="px-3 py-3 font-medium">{t('accounts.operation')}</th><th scope="col" className="px-3 py-3 text-right font-medium">{t('accounts.amount')}</th><th scope="col" className="px-5 py-3 text-right font-medium">{t('accounts.actions')}</th></tr></thead><tbody className="divide-y divide-line">{details.transactions.map(transaction => <tr key={transaction.id}><td className="whitespace-nowrap px-5 py-4 text-muted">{new Date(transaction.occurredAt).toLocaleDateString(i18n.language)}<span className="mt-1 block text-[10px]">{new Date(transaction.occurredAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}</span></td><td className="max-w-40 px-3 py-4"><span>{t(`accounts.${transaction.type}`)}</span>{transaction.note && <span className="mt-1 block break-words text-[11px] text-muted">{transaction.note}</span>}</td><td className={`whitespace-nowrap px-3 py-4 text-right tabular-nums ${transaction.type === 'deposit' ? 'text-accent' : 'text-warning'}`}>{transaction.type === 'deposit' ? '+' : '−'}{money(transaction.amountMinor, account.currency)}</td><td className="px-5 py-4"><div className="flex justify-end gap-3"><Button variant="ghost" type="button" disabled={busy || account.source === 'mt5' || transaction.source !== 'manual'} aria-label={`${t('accounts.editTransaction')} ${new Date(transaction.occurredAt).toLocaleString(i18n.language)}`} className="text-muted hover:text-foreground disabled:opacity-40" onClick={() => open({ kind: 'editTransaction', details, transaction })}>{t('accounts.edit')}</Button><Button variant="ghost" type="button" disabled={busy || account.source === 'mt5' || transaction.source !== 'manual'} aria-label={`${t('accounts.deleteTransaction')} ${new Date(transaction.occurredAt).toLocaleString(i18n.language)}`} className="text-muted hover:text-loss disabled:opacity-40" onClick={() => open({ kind: 'deleteTransaction', details, transaction })}>{t('accounts.delete')}</Button></div></td></tr>)}</tbody></DataTable></div>}
              </Card>
            </>}
          </div>
        </div>}
      </div>
    </>}
    {editor?.kind === 'createProp' && <AccountForm propAccount type={state.type} onClose={() => setEditor(null)} />}
    {editor?.kind === 'createAccount' && <AccountForm type={state.type} onClose={() => setEditor(null)} />}
    {editor?.kind === 'editAccount' && <AccountForm type={state.type} details={editor.details} onClose={() => setEditor(null)} />}
    {(editor?.kind === 'addTransaction' || editor?.kind === 'editTransaction') && <TransactionForm details={editor.details} transaction={editor.transaction} onClose={() => setEditor(null)} />}
    {(editor?.kind === 'deleteAccount' || editor?.kind === 'deleteTransaction') && <DeleteConfirmation details={editor.details} transaction={editor.kind === 'deleteTransaction' ? editor.transaction : undefined} onClose={() => setEditor(null)} />}
    {editor?.kind === 'connectBroker' && <BrokerConnectDialog details={editor.details} onClose={() => setEditor(null)} />}
    {editor?.kind === 'disconnectBroker' && <BrokerDisconnectDialog details={editor.details} onClose={() => setEditor(null)} />}
    {editor?.kind === 'importStatement' && <StatementImportDialog details={editor.details} onClose={() => setEditor(null)} />}
  </section>;
}
