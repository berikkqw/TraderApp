import { Button, Card, Input, Select } from '../../components/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PlanningSnapshot, TradeRecord } from '../../../shared/tradePlans';
import { useAccountsStore } from '../../store/accounts';
import { useLotCalculatorStore } from '../../store/lotCalculator';
import { useStrategiesStore } from '../../store/strategies';
import { useAppStore } from '../../store/app';
import { useNavigationStore } from '../../store/navigation';
import { formatAmount, formatDecimal } from '../lotCalculator/format';
import { DailyEditor } from './DailyEditor';
import { TradePlanWizard } from './TradePlanWizard';
import { TradeReview } from './TradeReview';
import { TradeActionDialog } from './TradeActionDialog';
import { TradeList, type TradeDialog } from './TradeList';
import { ErrorNotice, Field, inputClass, primaryClass, secondaryClass, today, type Failure } from './common';

type Tab = 'planned' | 'open' | 'needsReview' | 'unplanned' | 'closed';
const filters: Record<Tab, (trade: TradeRecord) => boolean> = { planned: trade => ['planned', 'expired', 'cancelled'].includes(trade.status), open: trade => trade.status === 'open', needsReview: trade => trade.needsReview && ['open', 'closed'].includes(trade.status), unplanned: trade => !trade.isPlanned && ['open', 'closed'].includes(trade.status), closed: trade => trade.status === 'closed' };
export function DailyPlanPage() {
  const { t, i18n } = useTranslation(); const language = i18n.language === 'en' ? 'en' : i18n.language === 'kk' ? 'kk' : 'ru';
  const accounts = useAccountsStore(state => state.snapshot?.accounts); const accountsStatus = useAccountsStore(state => state.status);
  const loadAccounts = useAccountsStore(state => state.load); const refreshAccounts = useAccountsStore(state => state.refresh);
  const initialAccount = useAccountsStore(state => state.selectedId);
  const instruments = useLotCalculatorStore(state => state.instruments); const instrumentsStatus = useLotCalculatorStore(state => state.status); const loadInstruments = useLotCalculatorStore(state => state.load);
  const strategies = useStrategiesStore(state => state.strategies); const strategiesStatus = useStrategiesStore(state => state.status); const loadStrategies = useStrategiesStore(state => state.load);
  const setPage = useAppStore(state => state.setPage);
  const target = useNavigationStore(state => state.target);
  const [selectedAccount, setSelectedAccount] = useState(target?.page === 'dailyPlan' ? target.accountId : initialAccount ?? ''); const [date, setDate] = useState(target?.page === 'dailyPlan' ? target.date : today);
  useEffect(() => {
    if (target?.page === 'dailyPlan') { setSelectedAccount(target.accountId); setDate(target.date); useNavigationStore.getState().consume(); }
  }, [target]);
  const [snapshotState, setSnapshotState] = useState<{ key: string; value: PlanningSnapshot } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null); const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<Tab>('planned'); const [wizard, setWizard] = useState(false); const [dialog, setDialog] = useState<TradeDialog | null>(null);
  const request = useRef(0); const mounted = useRef(true);
  const account = accounts?.find(item => item.id === selectedAccount) ?? accounts?.[0];
  const accountId = account?.id ?? ''; const contextKey = `${accountId}:${date}`;
  const snapshot = snapshotState?.key === contextKey ? snapshotState.value : null;
  const refresh = useCallback(async () => {
    if (!accountId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const sequence = ++request.current; setLoading(true);
    try {
      const result = await window.desktop.invoke('planning:snapshot', { accountId, date });
      if (!mounted.current || sequence !== request.current) return;
      if (result.ok) { setSnapshotState({ key: `${accountId}:${date}`, value: result.value }); setFailure(null); }
      else { setFailure(result); setSnapshotState(null); }
    } catch { if (mounted.current && sequence === request.current) { setFailure({ error: 'PLANNING_FAILED' }); setSnapshotState(null); } }
    finally { if (mounted.current && sequence === request.current) setLoading(false); }
  }, [accountId, date]);
  useEffect(() => { mounted.current = true; void loadAccounts(); void loadInstruments(); void loadStrategies(); return () => { mounted.current = false; request.current++; }; }, [loadAccounts, loadInstruments, loadStrategies]);
  useEffect(() => { setFailure(null); void refresh(); return () => { request.current++; }; }, [refresh]);
  useEffect(() => { if (wizard || dialog) return; const timer = window.setInterval(() => { void refresh(); void refreshAccounts(); }, 15000); return () => window.clearInterval(timer); }, [refresh, refreshAccounts, wizard, dialog]);
  async function afterWrite() { await refresh(); await refreshAccounts(); }
  const allTrades = snapshot?.trades ?? [];
  const resourcesFailed = accountsStatus === 'error' || instrumentsStatus === 'error' || strategiesStatus === 'error';
  return <div className="mt-7" data-testid="daily-plan-page">
    <div className="flex flex-wrap items-end gap-4"><div className="min-w-52 flex-1"><Field id="daily-account" label={t('dailyPlan.account')}><Select id="daily-account" disabled={wizard || Boolean(dialog)} value={accountId} onChange={event => setSelectedAccount(event.target.value)} className={inputClass}>{accounts?.map(item => <option key={item.id} value={item.id}>{item.name} · {item.type === 'real' ? t('accounts.real') : t('accounts.demo')} · {item.currency}</option>)}</Select></Field></div><Field id="daily-date" label={t('dailyPlan.date')}><Input id="daily-date" type="date" required value={date} disabled={wizard || Boolean(dialog)} onChange={event => setDate(event.target.value)} className={inputClass} /></Field><Button type="button" onClick={() => void refresh()} disabled={!account || loading} className={secondaryClass}>{t('dailyPlan.refresh')}</Button></div>
    {resourcesFailed && <div role="alert" className="mt-5 flex items-center gap-4 text-sm text-loss"><span>{t('dailyPlan.resourcesError')}</span><Button type="button" className={secondaryClass} onClick={() => { void loadAccounts(); void loadInstruments(); void loadStrategies(); }}>{t('dailyPlan.retry')}</Button></div>}
    {!account && accountsStatus === 'ready' && <Card variant="hud" className="mt-6 rounded-2xl border border-line bg-panel p-8 text-center"><p className="text-sm text-muted">{t('dailyPlan.noAccounts')}</p><Button variant="primary" type="button" onClick={() => setPage('accounts')} className={`${primaryClass} mt-5`}>{t('dailyPlan.openAccounts')}</Button></Card>}
    {(loading || accountsStatus === 'loading') && !snapshot && <p role="status" className="mt-6 text-sm text-muted">{t('dailyPlan.loading')}</p>}
    <ErrorNotice failure={failure} />
    {account && snapshot && <>
      <section aria-label={t('dailyPlan.disciplineWidget')} className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="discipline-widget">
        {[
          ['tradesToday', `${snapshot.discipline.tradesToday} / ${snapshot.dailyPlan?.maxTrades ?? '—'}`],
          ['realizedPnl', `${formatAmount(snapshot.discipline.realizedPnlMinor / 100, account.currency, language)} / ${snapshot.dailyPlan ? formatAmount(-snapshot.dailyPlan.maxLossMinor / 100, account.currency, language) : '—'}`],
          ['unplannedWeek', String(snapshot.discipline.unplannedThisWeek)],
          ['compliance', snapshot.discipline.complianceRate === null ? '—' : `${formatDecimal(snapshot.discipline.complianceRate, language, 1)}%`],
        ].map(([key, value]) => <Card variant="hud" key={key} className="rounded-xl border border-line bg-panel p-4"><p className="text-xs text-muted">{t(`dailyPlan.${key}`)}</p><p className="mt-2 text-xl font-semibold" data-testid={`discipline-${key}`}>{value}</p>{key === 'compliance' && <p className="mt-1 text-[11px] text-muted">{t('dailyPlan.complianceSample', { count: snapshot.discipline.executedCount })}</p>}</Card>)}
      </section>
      <DailyEditor key={`${contextKey}:${snapshot.dailyPlan?.id ?? 'new'}`} account={account} date={date} plan={snapshot.dailyPlan} instruments={instruments} strategies={strategies} onSaved={afterWrite} />
      <Card variant="hud" className="mt-6 rounded-2xl border border-line bg-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-4"><h2 className="font-semibold">{t('dailyPlan.trades')}</h2><Button variant="primary" type="button" data-testid="trade-plan-start" disabled={resourcesFailed || instrumentsStatus !== 'ready' || strategiesStatus !== 'ready' || date !== today()} onClick={() => setWizard(true)} className={primaryClass}>{t('dailyPlan.newTradePlan')}</Button></div>
        {date !== today() && <p className="mt-3 text-xs text-warning">{t('dailyPlan.todayOnly')}</p>}
        <p className="mt-3 text-xs text-muted">{t('dailyPlan.allTradeDates')}</p>
        {account.source === 'mt5' && <p className="mt-4 rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs leading-5 text-warning">{t('dailyPlan.brokerHint')}</p>}
        <div className="prism-segmented mt-5" role="tablist" aria-label={t('dailyPlan.tradeTabs')}>{(Object.keys(filters) as Tab[]).map(item => <Button variant="ghost" type="button" key={item} role="tab" id={`trade-tab-${item}`} aria-controls="trade-list" aria-selected={item === tab} data-testid={`trade-tab-${item}`} onClick={() => setTab(item)} className={`prism-segment !border-transparent px-3 py-2 text-xs ${item === tab ? '!bg-accent !text-accent-contrast' : 'text-muted'}`}>{t(`dailyPlan.tabs.${item}`)} <span className="ml-1">{allTrades.filter(filters[item]).length}</span></Button>)}</div>
        <div id="trade-list" role="tabpanel" aria-labelledby={`trade-tab-${tab}`} className="mt-4"><TradeList trades={allTrades.filter(filters[tab])} isBroker={account.source === 'mt5'} onAction={setDialog} /></div>
      </Card>
      {wizard && <TradePlanWizard account={account} instruments={instruments} strategies={strategies} snapshot={snapshot} date={date} onClose={() => setWizard(false)} onSaved={afterWrite} />}
      {dialog && (dialog.kind === 'review' || dialog.kind === 'close' ? <TradeReview trade={dialog.trade} strategies={strategies} mistakes={snapshot.mistakes} closing={dialog.kind === 'close'} onClose={() => setDialog(null)} onSaved={afterWrite} /> : <TradeActionDialog trade={dialog.trade} kind={dialog.kind} plans={allTrades} onClose={() => setDialog(null)} onSaved={afterWrite} />)}
    </>}
  </div>;
}
