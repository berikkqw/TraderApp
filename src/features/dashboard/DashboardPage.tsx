import { usePortfolioOverview } from './usePortfolioOverview';
import { ExchangeAnalytics } from './ExchangeAnalytics';
import { AllAccounts } from './AllAccounts';
import { JournalAnalytics } from './JournalAnalytics';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, ArrowDownLeft, ArrowUpRight, ArrowRight, CheckCheck, CircleDollarSign, ListChecks, RefreshCw, ShieldCheck } from 'lucide-react';
import { AnimatedNumber, AreaChart, BarChart, Button, Card, DonutChart, EmptyState, Gauge, InfoNote, KpiTile, ProgressBarRow, SegmentedControl, Select, Skeleton, StatusPill } from '../../components/ui';
import { useAppStore } from '../../store/app';
import { useNavigationStore } from '../../store/navigation';
import { useDashboard } from './useDashboard';

const palette = ['accent', 'purple', 'blue', 'pink', 'warning', 'lime', 'profit', 'secondary'];
const weekdayKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const localDate = (iso: string) => { const date = new Date(iso); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };

function DashboardSkeleton() {
  return <div className="grid grid-cols-1 gap-4 md:grid-cols-2 min-[75rem]:grid-cols-12" data-testid="dashboard-loading" aria-busy="true">
    {[6, 3, 3, 4, 4, 4, 4, 4, 4, 8, 4].map((span, index) => <Card key={index} variant="hud" className={`min-h-56 ${span === 6 ? 'min-[75rem]:col-span-6' : span === 3 ? 'min-[75rem]:col-span-3' : span === 8 ? 'min-[75rem]:col-span-8' : 'min-[75rem]:col-span-4'}`}>
      <Skeleton className="!h-3 !w-2/5" /><Skeleton className="mt-5 !h-9 !w-3/5" /><Skeleton className="mt-7 !h-24" />
    </Card>)}
  </div>;
}

export function DashboardPage() {
  const {t}=useTranslation();const range=useAppStore(s=>s.dashboardRange),accountId=useAppStore(s=>s.selectedAccountId),exchangeId=useAppStore(s=>s.selectedExchangeId);
  const portfolio=usePortfolioOverview(range),exchange=portfolio.data?.exchanges.find(e=>e.id===exchangeId),manual=portfolio.data?.manual.find(a=>a.id===accountId);
  const select=(id:string,isExchange:boolean)=>{if(isExchange)useAppStore.getState().setSelectedExchangeId(id);else useAppStore.getState().setSelectedAccountId(id);};
  return <section className="space-y-5" data-testid="dashboard-page"><AllAccounts revision={portfolio.data?.generatedAt} overview={portfolio.data} onSelect={select} selected={exchangeId?'exchange:'+exchangeId:accountId} onRefresh={portfolio.refresh}/>
    {portfolio.error&&<p role="alert">{t('dashboard.loadError')} <Button onClick={portfolio.refresh}>{t('dashboard.retry')}</Button></p>}
    {exchangeId?(exchange?<ExchangeAnalytics key={exchange.id} data={exchange} onRefresh={portfolio.refresh}/>:<Card className="p-4">{t(portfolio.data?'overview.selectAccount':'accounts.loading')}</Card>):accountId?<><div className="grid gap-3 sm:grid-cols-2">{manual&&[['inflow',manual.depositsMinor],['outflow',manual.withdrawalsMinor]].map(([label,value])=><Card key={label} className="p-4"><p className="text-xs text-muted">{t('overview.'+label)}</p><strong>{(Number(value)/100).toLocaleString(undefined,{minimumFractionDigits:2})} {manual.currency}</strong></Card>)}</div><JournalDashboard/></>:<Card className="p-5"><p className="text-sm text-muted">{t('overview.selectAccount')}</p></Card>}
  </section>;
}
function JournalDashboard() {
  const { t, i18n } = useTranslation();
  const accountId = useAppStore(state => state.selectedAccountId), range = useAppStore(state => state.dashboardRange), setPage = useAppStore(state => state.setPage);
  const { snapshot, loading, error, refresh } = useDashboard({ accountId, range }, i18n.language);
  const [currencyPreference, setCurrency] = useState('');
  const [distribution, setDistribution] = useState<'weekday' | 'month'>('weekday');
  const currency = snapshot?.currencies.find(row => row.currency === currencyPreference) ?? snapshot?.currencies[0];
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const money = (minor: number, code = currency?.currency ?? '') => `${new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100)} ${code}`;
  const percent = (value: number | null | undefined) => value === null || value === undefined ? '—' : `${number.format(value)}%`;
  const empty = (description = 'noTradesHint') => <EmptyState title={t('dashboard.noData')} description={t(`dashboard.${description}`)} icon={<Activity size={19} />} />;
  const stats = currency?.performance, result = stats?.currencies[0];
  const strategyName = (name: string | null) => name ?? t('dashboard.noStrategy');
  const pointLabel = (label: string) => new Date(`${label}T00:00:00Z`).toLocaleDateString(i18n.language, { month: 'short', day: '2-digit', timeZone: 'UTC' });
  const chartData = currency?.curve.map(row => ({ label: pointLabel(row.label), value: row.value })) ?? [];
  const pnlStrategies = currency?.strategies.filter(row => row.pnlMinor !== 0) ?? [];
  const navigate = useNavigationStore(state => state.navigate);

  return <section data-testid="journal-dashboard" aria-label={t('dashboard.title')} className="space-y-5">
    
    <div className="flex flex-wrap items-start justify-between gap-3">
      <InfoNote>{t('dashboard.scopeNote', { currency: currency?.currency ?? '—' })}</InfoNote>
      <div className="flex items-center gap-2">
        {(snapshot?.currencies.length ?? 0) > 1 && <label className="flex items-center gap-2 text-xs text-secondary">{t('dashboard.currency')}<Select data-testid="dashboard-currency" aria-label={t('dashboard.currency')} value={currency?.currency} onChange={event => setCurrency(event.target.value)}>{snapshot?.currencies.map(row => <option key={row.currency}>{row.currency}</option>)}</Select></label>}
        <Button onClick={refresh} disabled={loading} title={t('dashboard.refresh')} aria-label={t('dashboard.refresh')} data-testid="dashboard-refresh"><RefreshCw size={15} /></Button>
      </div>
    </div>

    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-loss/30 bg-loss/10 p-4 text-sm text-loss">{t('dashboard.loadError')}<Button onClick={refresh}>{t('dashboard.retry')}</Button></div>}
    {loading ? <DashboardSkeleton /> : !snapshot ? <Card variant="hud">{empty('loadError')}</Card> : <>
      <div className="flex justify-end text-[10px] text-muted"><span className="font-mono">{t('dashboard.updated', { time: new Date(snapshot.generatedAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) })}</span></div>
      {!snapshot.accountCount && <Card variant="hud"><EmptyState title={t('dashboard.noAccounts')} description={t('dashboard.noAccountsHint')} action={<Button variant="primary" onClick={() => setPage('accounts')}>{t('dashboard.addAccount')}<ArrowRight size={15} /></Button>} /></Card>}
      <JournalAnalytics currency={currency}/>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 min-[75rem]:grid-cols-12">
        <Card variant="hud" className="md:col-span-2 min-[75rem]:col-span-6" title={t('dashboard.pnl')} subtitle={t('dashboard.pnlHint')} actions={<StatusPill tone="accent">{currency?.currency ?? '—'}</StatusPill>}>
          {currency && stats && stats.tradeCount > 0 ? <>
            <div className="mb-3 flex flex-wrap items-baseline gap-3"><strong data-testid="dashboard-total-pnl" className={`break-all text-[clamp(1.5rem,2.6vw,2.5rem)] font-semibold tabular-nums tracking-tight ${currency.totalPnlMinor >= 0 ? 'text-profit' : 'text-loss'}`}><AnimatedNumber value={currency.totalPnlMinor} format={amount => `${amount > 0 ? '+' : ''}${money(amount)}`} /></strong>
              {currency.deltaMinor !== null && <StatusPill tone={currency.deltaMinor >= 0 ? 'profit' : 'loss'}>{currency.deltaMinor >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownLeft size={12} />}{currency.deltaPercent !== null ? percent(currency.deltaPercent) : money(currency.deltaMinor)}</StatusPill>}
            </div>
            <p className="prism-caption mb-4">{currency.previousPnlMinor !== null ? t('dashboard.previous', { amount: money(currency.previousPnlMinor) }) : t('dashboard.allHistory')}</p>
            <AreaChart label={t('dashboard.pnl')} data={chartData} xKey="label" series={[{ key: 'value', label: currency.currency, color: currency.totalPnlMinor >= 0 ? 'var(--color-profit)' : 'var(--color-loss)' }]} />
          </> : empty()}
        </Card>
        <Card variant="hud" className="min-[75rem]:col-span-3" title={t('dashboard.outcomes')} subtitle={t('dashboard.closedOnly')}>
          {stats && stats.tradeCount > 0 ? <DonutChart data={[{ name: t('dashboard.win'), value: stats.wins, color: 'var(--color-profit)' }, { name: t('dashboard.loss'), value: stats.losses, color: 'var(--color-loss)' }, { name: t('dashboard.be'), value: stats.breakeven, color: 'var(--color-purple)' }]} centerValue={String(stats.tradeCount)} centerLabel={t('dashboard.trades')} /> : empty()}
        </Card>
        <Card variant="hud" className="min-[75rem]:col-span-3" title={t('dashboard.strategyPnl')} subtitle={t('dashboard.strategyPnlHint')}>
          {pnlStrategies.length ? <><DonutChart data={pnlStrategies.map((row, index) => ({ name: strategyName(row.name), value: Math.abs(row.pnlMinor) / 100, color: `var(--color-${palette[index % palette.length]})` }))} centerValue={currency?.currency} centerLabel={t('dashboard.absoluteShare')} />
            <div className="mt-3 space-y-2 border-t border-line pt-3">{pnlStrategies.map(row => <div key={row.id ?? 'none'} className="flex items-center justify-between gap-3 text-[11px]"><span className="truncate text-secondary" title={strategyName(row.name)}>{strategyName(row.name)}</span><span className={`shrink-0 font-mono ${row.pnlMinor >= 0 ? 'text-profit' : 'text-loss'}`}>{money(row.pnlMinor)}</span></div>)}</div></> : empty('noMovement')}
        </Card>

        <Card variant="hud" className="min-[75rem]:col-span-4" title={t('dashboard.strategyPerformance')} subtitle={t('dashboard.strategyPerformanceHint')} actions={<CheckCheck size={17} className="text-accent" />}>
          {currency?.strategies.length ? <div className="space-y-5">{currency.strategies.map(row => <div key={row.id ?? 'none'}><ProgressBarRow label={strategyName(row.name)} value={row.winRate ?? 0} max={100} displayValue={percent(row.winRate)} target={50} /><div className="mt-1 flex justify-between gap-2 font-mono text-[10px] text-muted"><span>{t('dashboard.sample', { count: row.tradeCount })}</span><span>{t('dashboard.avgR')} {row.avgR === null ? '—' : `${number.format(row.avgR)}R`}</span></div></div>)}</div> : empty()}
        </Card>
        <div className="grid grid-cols-2 gap-4 min-[75rem]:col-span-4">
          <KpiTile label={t('dashboard.trades')} value={String(stats?.tradeCount ?? 0)} numericValue={stats?.tradeCount ?? 0} sparkline={currency?.trends.trades} />
          <KpiTile label={t('dashboard.winRate')} value={percent(stats?.winRate)} numericValue={stats?.winRate ?? undefined} format={percent} sparkline={currency?.trends.winRate} />
          <KpiTile label={t('dashboard.profitFactor')} value={result?.profitFactor === null || result?.profitFactor === undefined ? result?.profitFactorState === 'noLosses' ? '∞' : '—' : number.format(result.profitFactor)} numericValue={result?.profitFactor ?? undefined} format={value => number.format(value)} sparkline={currency?.trends.profitFactor} />
          <KpiTile label={t('dashboard.avgR')} value={stats?.avgR === null || stats?.avgR === undefined ? '—' : `${number.format(stats.avgR)}R`} numericValue={stats?.avgR ?? undefined} format={value => `${number.format(value)}R`} sparkline={currency?.trends.avgR} />
        </div>
        <Card variant="hud" className="min-[75rem]:col-span-4" title={t('dashboard.discipline')} subtitle={t('dashboard.disciplineHint')} actions={<ShieldCheck size={17} className="text-accent" />}>
          {snapshot.complianceRate === null ? empty('noExecuted') : <><Gauge value={snapshot.complianceRate} label={t('dashboard.compliance')} /><div className="mt-2 grid grid-cols-3 gap-2 border-t border-line pt-4 text-center">
            <div><div className="text-lg font-semibold tabular-nums text-warning">{snapshot.unplannedCount}</div><div className="prism-caption mt-1">{t('dashboard.unplanned')}</div></div>
            <div><div className="text-sm font-semibold tabular-nums text-loss">{result ? money(result.maxDrawdownMinor) : '—'}</div><div className="prism-caption mt-1">{t('dashboard.maxDrawdown')}</div></div>
            <div><div className="text-lg font-semibold tabular-nums">{snapshot.ruleBreakCount}</div><div className="prism-caption mt-1">{t('dashboard.ruleBreaks')}</div></div>
          </div></>}
        </Card>

        <Card variant="hud" className="min-[75rem]:col-span-4" title={t('dashboard.distribution')} subtitle={t('dashboard.distributionHint')} actions={<SegmentedControl<'weekday' | 'month'> value={distribution} onChange={setDistribution} options={[{ value: 'weekday', label: t('dashboard.weekday') }, { value: 'month', label: t('dashboard.month') }]} />}>
          {stats?.tradeCount ? <BarChart label={t('dashboard.distribution')} data={distribution === 'weekday' ? (currency?.weekdays ?? []).map((row, index) => ({ label: t(`dashboard.weekdays.${weekdayKeys[index]}`), value: row.value })) : (currency?.months ?? []).map(row => ({ ...row }))} xKey="label" series={[{ key: 'value', label: currency?.currency ?? '', color: 'var(--color-accent)' }]} /> : empty()}
        </Card>
        <Card variant="hud" className="min-[75rem]:col-span-4" title={t('dashboard.plannedComparison')} subtitle={t('dashboard.executedOnly')}>
          {snapshot.executedCount ? <BarChart label={t('dashboard.plannedComparison')} data={[{ label: t('dashboard.planned'), planned: snapshot.plannedCount, unplanned: 0 }, { label: t('dashboard.unplanned'), planned: 0, unplanned: snapshot.unplannedCount }]} xKey="label" series={[{ key: 'planned', label: t('dashboard.planned'), color: 'var(--color-accent)' }, { key: 'unplanned', label: t('dashboard.unplanned'), color: 'var(--color-warning)' }]} /> : empty('noExecuted')}
        </Card>
        <Card variant="hud" className="min-[75rem]:col-span-4" title={t('dashboard.mistakeCost')} subtitle={t('dashboard.mistakeHint')}>
          {currency?.mistakes.length ? <BarChart label={t('dashboard.mistakeCost')} data={currency.mistakes.map(row => ({ label: snapshot.mistakes.find(item => item.id === row.id)?.name ?? t('dashboard.unknownMistake'), value: row.lossMinor / 100 }))} xKey="label" series={[{ key: 'value', label: currency.currency, color: 'var(--color-pink)' }]} /> : empty('noMistakes')}
        </Card>

        <Card variant="hud" className="md:col-span-2 min-[75rem]:col-span-8" title={t('dashboard.recent')} subtitle={t('dashboard.recentHint')} actions={<Button variant="ghost" onClick={() => setPage('archive')}>{t('dashboard.openArchive')}<ArrowRight size={14} /></Button>}>
          {snapshot.recent.length ? <div className="divide-y divide-line" data-testid="dashboard-recent-trades">{snapshot.recent.map(trade => <button type="button" key={trade.id} onClick={() => trade.status === 'closed' ? navigate({ page: 'archive', tradeId: trade.id }) : navigate({ page: 'dailyPlan', accountId: trade.accountId, date: localDate(trade.openedAt) })} className="group flex w-full flex-wrap items-center justify-between gap-3 rounded-lg px-1 py-3 text-left transition-colors hover:bg-elevated">
            <div className="flex min-w-0 items-center gap-3"><span className={`rounded-lg border border-line p-2 ${trade.side === 'buy' ? 'text-profit' : 'text-loss'}`}>{trade.side === 'buy' ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />}</span><div className="min-w-0"><p className="flex items-center gap-2 text-sm font-semibold">{trade.symbol}<span className="font-mono text-[10px] font-normal text-muted">{t(`dashboard.${trade.side}`)}</span></p><p className="mt-1 max-w-72 truncate text-[11px] text-secondary" title={`${trade.accountName} · ${strategyName(trade.strategyName)}`}>{trade.accountName} · {strategyName(trade.strategyName)}</p></div></div>
            <div className="flex flex-wrap items-center justify-end gap-3"><div className="flex flex-wrap gap-1.5"><StatusPill tone={trade.status === 'closed' ? 'neutral' : trade.status === 'open' ? 'info' : 'purple'}>{t(`dashboard.status.${trade.status}`)}</StatusPill><StatusPill tone={trade.isPlanned ? 'accent' : 'warning'}>{t(trade.isPlanned ? 'dashboard.planned' : 'dashboard.unplanned')}</StatusPill>{trade.needsReview && <StatusPill tone="pink">{t('dashboard.needsReview')}</StatusPill>}</div><div className="min-w-28 text-right"><p className={`text-sm font-semibold tabular-nums ${trade.status !== 'closed' ? 'text-secondary' : trade.pnlMinor >= 0 ? 'text-profit' : 'text-loss'}`}>{trade.status === 'closed' ? money(trade.pnlMinor, trade.currency) : '—'}</p><time className="mt-1 font-mono text-[10px] text-muted" dateTime={trade.closedAt ?? trade.openedAt}>{new Date(trade.closedAt ?? trade.openedAt).toLocaleDateString(i18n.language, { day: '2-digit', month: 'short' })}</time></div><ArrowRight size={13} className="text-muted group-hover:text-accent" /></div>
          </button>)}</div> : empty()}
        </Card>
        <Card variant="hud" className="md:col-span-2 min-[75rem]:col-span-4" title={t('dashboard.todayPlan')} subtitle={t('dashboard.todayPlanHint')} actions={<ListChecks size={17} className="text-accent" />}>
          {snapshot.today.length ? <div className="max-h-96 space-y-6 overflow-y-auto pr-1">{snapshot.today.map(plan => <div key={plan.accountId} className="space-y-3"><div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium" title={plan.accountName}>{plan.accountName}</span><StatusPill tone={plan.maxTrades === null ? 'warning' : 'accent'}>{plan.maxTrades === null ? t('dashboard.noPlan') : plan.date}</StatusPill></div>
            {plan.maxTrades === null ? <p className="text-xs leading-5 text-secondary">{t('dashboard.noPlanHint')}</p> : <><ProgressBarRow label={t('dashboard.tradesToday')} value={plan.tradesToday} max={Math.max(1, plan.maxTrades)} target={plan.maxTrades} displayValue={`${plan.tradesToday} / ${plan.maxTrades}`} /><ProgressBarRow label={t('dashboard.lossToday')} value={Math.max(0, -plan.realizedPnlMinor)} max={plan.maxLossMinor ?? 1} target={plan.maxLossMinor ?? 1} displayValue={`${money(Math.max(0, -plan.realizedPnlMinor), plan.currency)} / ${money(plan.maxLossMinor ?? 0, plan.currency)}`} />{plan.notes && <p className="line-clamp-3 text-xs leading-5 text-secondary" title={plan.notes}>{plan.notes}</p>}</>}
            <Button variant="ghost" onClick={() => navigate({ page: 'dailyPlan', accountId: plan.accountId, date: plan.date })} className="!px-0 text-xs">{t('dashboard.openPlan')}<ArrowRight size={13} /></Button>
          </div>)}</div> : <EmptyState title={t('dashboard.noPlan')} description={t('dashboard.noAccountsHint')} icon={<CircleDollarSign size={19} />} />}
          {snapshot.accountCount > snapshot.today.length && <p className="mt-3 text-xs text-muted">{t('dashboard.firstAccounts', { count: snapshot.today.length })}</p>}
        </Card>
      </div>
      <p className="text-[11px] leading-5 text-muted">{t('dashboard.methodNote')}</p>
    </>}
  </section>;
}
