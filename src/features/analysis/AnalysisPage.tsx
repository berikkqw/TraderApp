import { H1_M5_STRATEGY_ID } from '../../../shared/strategyPresets';
import { PriceLevels } from '../../components/PriceLevels';
import { ArrowDownRight, ArrowUpRight, Compass, Plus, RefreshCw, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, DataTable, Select, Skeleton, StatusPill } from '../../components/ui';
import type { AnalysisContext, AnalysisAnalyzerId } from '../../../shared/analysis';
import type { AnalysisRunInput, StrategyAnalysisResult } from '../../../shared/analysisEngine';
import { chartTimeframes, type ChartError, type ChartTimeframe, type MarketProviderId, type MarketSymbol } from '../../../shared/charts';
import { strategyText } from '../../../shared/strategies';
import { getActiveSessions } from '../../domain/sessions';
import { useAppStore } from '../../store/app';
import { ChartErrorNotice, buttonClass, controlClass } from '../chart/common';
import { useMarketData } from '../chart/useMarketData';
import { AnalysisDirection, AnalysisPercentage } from './AnalysisMetrics';
import { useAnalysis } from './useAnalysis';
import { displayedDirection, historicalSummary } from './presentation';
import { formatAnalysisPrice, StrategyContext } from './StrategyContext';
export { AnalysisBoard as AnalysisPage } from './AnalysisBoard';

export function LegacyAnalysisPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : i18n.resolvedLanguage === 'kk' ? 'kk' : 'ru';
  const setPage = useAppStore(state => state.setPage);
  const [context, setContext] = useState<AnalysisContext | null>(null);
  const [contextError, setContextError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [provider, setProvider] = useState<MarketProviderId>('binance');
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState<ChartTimeframe>('M15');
  const [retry, setRetry] = useState(0);
  const [symbols, setSymbols] = useState<MarketSymbol[]>([]);
  const [symbolError, setSymbolError] = useState<ChartError | null>(null);
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  const [cancelled, setCancelled] = useState(false);
  const [soundAlerts, setSoundAlerts] = useState(() => localStorage.getItem('traderapp.analysis.soundAlerts') !== 'off');
  const data = useMarketData({ provider, symbol, timeframe }, retry);
  const loadContext = useCallback(async () => {
    setContextError(null);
    try { const result = await window.desktop.invoke('analysis:context', undefined); if (result.ok) setContext(result.value); else setContextError(result.error); }
    catch { setContextError('ANALYSIS_FAILED'); }
  }, []);
  useEffect(() => { void loadContext(); const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30000); return () => window.clearInterval(timer); }, [loadContext]);
  useEffect(() => {
    let disposed = false; setSymbols([]); setSymbolError(null);
    void window.desktop.invoke('chart:symbols', { provider }).then(result => { if (!disposed) { if (result.ok) setSymbols(result.value); else setSymbolError(result.error); } }).catch(() => { if (!disposed) setSymbolError('CHART_FAILED'); });
    return () => { disposed = true; };
  }, [provider, retry]);
  const candles = useMemo(() => data.closedCandles.slice(-500), [data.closedCandles]);
  const input = useMemo<AnalysisRunInput | null>(() => context && candles.length ? {
    selection: { provider, symbol, timeframe }, candles, sessions: context.sessions,
    strategies: context.strategies.flatMap(item => item.config.analyzerId && (item.strategy.id!==H1_M5_STRATEGY_ID||timeframe==='H1') ? [{ strategyId: item.strategy.id, analyzerId: item.config.analyzerId }] : []),
  } : null, [provider, symbol, timeframe, candles, context]);
  const engine = useAnalysis(input);
  useEffect(() => { setCancelled(false); }, [input]);
  const resultMap = new Map(engine.result?.strategies.map(item => [item.strategyId, item]) ?? []);
  const activeSessions = context ? getActiveSessions(now, context.sessions) : [];
  const activeSessionText = activeSessions.length ? activeSessions.map(item => t(`archive.sessionValues.${item.name}`)).join(' · ') : t('chart.noActiveSession');
  const dataError = data.error ?? symbolError;
  const lastClose = candles.at(-1)?.close;
  async function configure(strategyId: string, analyzerId: AnalysisAnalyzerId | null) {
    const config = context?.strategies.find(item => item.strategy.id === strategyId)?.config;
    if (!config) return;
    setSaving(strategyId); setContextError(null);
    try {
      const result = await window.desktop.invoke('analysis:configure', { strategyId, analyzerId, expectedRevision: config.revision });
      if (result.ok) setContext(previous => previous && ({ ...previous, strategies: previous.strategies.map(item => item.strategy.id === strategyId ? { ...item, config: result.value } : item) }));
      else setContextError(result.error);
    } catch { setContextError('ANALYSIS_FAILED'); }
    finally { setSaving(null); }
  }
  function signalText(result: StrategyAnalysisResult | undefined) { return result?.selectedSignal ? t(`analysis.patterns.${result.selectedSignal.kind}`, { defaultValue: result.selectedSignal.kind }) : t('analysis.noSignal'); }
  return <section className="mt-7 space-y-5" data-testid="analysis-page">
    <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_auto]"><div className="min-w-0"><p className="font-mono text-[10px] tracking-[.14em] text-accent">{t('analysisDesk.eyebrow')}</p><p className="mt-2 text-xs leading-5 text-muted">{t('analysisDesk.intro')}</p></div><Button variant="primary" onClick={() => setPage('strategies')} data-testid="analysis-manage-strategies"><Plus size={15} />{t('analysisDesk.manage')}</Button></div>
    <Card className="overflow-hidden hover:!translate-y-0">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3">
        <div className="flex flex-wrap items-center gap-4"><span className="rounded-xl border border-line bg-canvas p-2.5 text-accent"><Compass size={19} /></span><div><p className="text-[10px] text-muted">{t('analysisDesk.marketContext')}</p><p className="mt-1 text-sm font-semibold">{symbol} <span className="font-mono text-xs font-normal text-muted">· {timeframe}</span></p></div><div className="border-l border-line pl-4"><p className="text-[10px] text-muted">{t('analysisDesk.lastClose')}</p><p className="mt-1 font-mono text-sm" data-testid="analysis-close-price">{lastClose === undefined ? '—' : formatAnalysisPrice(lastClose, language)}</p></div></div>
        <div className="flex flex-wrap items-center gap-3"><div className="text-right text-[10px]"><p className="text-muted">{activeSessionText}</p><p className={`mt-1 ${data.status === 'live' ? 'text-accent' : 'text-muted'}`} role="status" data-testid="analysis-market-status">{t(`chart.status.${data.status}`)}</p></div><Button variant="ghost" aria-pressed={soundAlerts} onClick={() => { const next = !soundAlerts; setSoundAlerts(next); localStorage.setItem('traderapp.analysis.soundAlerts', next ? 'on' : 'off'); }} aria-label={t('analysis.soundAlerts')} title={t('analysis.soundAlerts')} data-testid="analysis-sound-alerts">{soundAlerts ? '🔔' : '🔕'}</Button><Button variant="ghost" onClick={() => { setRetry(value => value + 1); void loadContext(); }} aria-label={t('chart.refresh')} data-testid="analysis-refresh"><RefreshCw size={15} /></Button></div>
      </div>
      <details className="border-t border-line px-5 py-2" data-testid="analysis-market-controls"><summary className="cursor-pointer text-[11px] text-muted"><span className="inline-flex items-center gap-2"><SlidersHorizontal size={12} />{t('analysisDesk.changeContext')}</span></summary><p className="mt-3 text-[11px] leading-5 text-muted">{t('analysisDesk.contextHint')}</p><div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5 text-xs text-muted">{t('chart.provider')}<Select value={provider} onChange={event => { const value = event.target.value as MarketProviderId; setProvider(value); setSymbol(value === 'binance' ? 'BTCUSDT' : 'EURUSD'); }} className={controlClass} data-testid="analysis-provider"><option value="binance">Binance</option><option value="forex">{t('chart.forexStub')}</option></Select></label>
        <label className="flex min-w-40 flex-1 flex-col gap-1.5 text-xs text-muted">{t('chart.instrument')}<Select value={symbol} onChange={event => setSymbol(event.target.value)} className={controlClass} data-testid="analysis-symbol">{!symbols.some(item => item.symbol === symbol) && <option value={symbol}>{symbol}</option>}{symbols.map(item => <option key={item.symbol} value={item.symbol}>{item.symbol}</option>)}</Select></label>
        <label className="flex flex-col gap-1.5 text-xs text-muted">{t('chart.timeframe')}<Select value={timeframe} onChange={event => setTimeframe(event.target.value as ChartTimeframe)} className={controlClass} data-testid="analysis-timeframe">{chartTimeframes.map(value => <option key={value} value={value}>{value}</option>)}</Select></label>
      </div></details>
    </Card>
    <div className="rounded-xl border border-warning/25 bg-warning/5 px-4 py-3 text-xs leading-5 text-warning" role="note" data-testid="analysis-disclaimer">{t('analysis.disclaimer')}</div>
    {contextError && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-loss/20 p-3 text-xs text-loss"><span>{t(`analysis.errors.${contextError}`, { defaultValue: t('analysis.errors.ANALYSIS_FAILED') })}</span><Button type="button" className={buttonClass} onClick={() => void loadContext()}>{t('settings.retry')}</Button></div>}
    {dataError && <div className="space-y-2" data-testid="analysis-no-data"><ChartErrorNotice error={dataError} />{provider === 'forex' && <Button type="button" onClick={() => setPage('settings')} className={buttonClass}>{t('chart.openSettings')}</Button>}</div>}
    {!context && !contextError && <div role="status" className="space-y-3"><span className="sr-only">{t('analysis.loading')}</span><Skeleton className="!h-5 !w-44" /><Skeleton className="!h-24" /></div>}
    {context && <>
      {!data.loading && !candles.length && !dataError && <p className="rounded-xl border border-dashed border-line p-6 text-sm text-muted" data-testid="analysis-empty-candles">{t('analysis.noClosedCandles')}</p>}
      {engine.running && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/20 bg-accent/5 px-4 py-3" role="status" data-testid="analysis-running"><span className="text-xs text-accent">{t('analysis.backgroundProgress', { completed: engine.progress.completed, total: engine.progress.total })}</span><progress className="h-1.5 flex-1 accent-accent" aria-label={t('analysis.backtesting')} max={Math.max(1, engine.progress.total)} value={engine.progress.completed} /><Button type="button" className={buttonClass} onClick={() => { engine.cancel(); setCancelled(true); }} data-testid="analysis-cancel">{t('analysis.cancel')}</Button></div>}
      {(engine.error || cancelled) && <div className="flex items-center justify-between gap-3 rounded-xl border border-warning/20 p-4 text-xs text-warning" role={engine.error ? 'alert' : 'status'}><span>{t(cancelled ? 'analysis.cancelled' : 'analysis.workerError')}</span><Button type="button" className={buttonClass} onClick={() => { setCancelled(false); engine.retry(); }} data-testid="analysis-retry">{t('settings.retry')}</Button></div>}
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-semibold">{t('analysis.strategySignals')}</h2>{engine.result?.asOf != null && <p className="text-[10px] text-muted" data-testid="analysis-as-of">{t('analysis.asOf', { time: new Date(engine.result.asOf * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC') })}</p>}</div>
      <p className="!mt-2 text-[10px] leading-5 text-muted">{t('analysisDesk.closedSnapshot')}</p>
      {!context.strategies.length && <p className="rounded-xl border border-dashed border-line p-5 text-sm text-muted">{t('analysis.noStrategies')}</p>}
      <div className="grid items-start gap-4 min-[68rem]:grid-cols-2">{context.strategies.filter(item=>item.strategy.id!==H1_M5_STRATEGY_ID||timeframe==='H1').map(item => {
        const result = resultMap.get(item.strategy.id); const stats = historicalSummary(result); const estimate = result?.estimate;
        const best = engine.result?.bestStrategyId === item.strategy.id;
        return <Card variant="hud" key={item.strategy.id} data-testid="analysis-strategy-card" data-strategy-id={item.strategy.id} data-best={best} className={`min-w-0 border bg-panel p-5 ${best ? 'border-accent/60' : 'border-line'}`}>
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="mb-2 flex flex-wrap items-center gap-2"><StatusPill tone={item.strategy.isTemplate ? 'neutral' : 'purple'}>{t(item.strategy.isTemplate ? 'strategies.template' : 'strategies.custom')}</StatusPill>{best && <StatusPill tone="accent">{t('analysis.best')}</StatusPill>}</div><h3 className="break-words text-base font-semibold">{strategyText(item.strategy, language).name}</h3></div>{result && <AnalysisDirection direction={displayedDirection(result)} />}</div>
          <label className="mt-4 flex flex-wrap items-center gap-3 text-[10px] text-muted">{t('analysisDesk.modelSettings')}<Select value={item.config.analyzerId ?? ''} disabled={saving !== null||item.strategy.id===H1_M5_STRATEGY_ID} onChange={event => void configure(item.strategy.id, event.target.value ? event.target.value as AnalysisAnalyzerId : null)} className={`${controlClass} min-w-28 flex-1 !py-2`} data-testid="analysis-analyzer"><option value="">{t('analysis.unbound')}</option><option value="snr">SNR</option><option value="smc">SMC</option><option value="ict">ICT</option><option value="ict2">ICT 2</option></Select></label>
          {!item.config.analyzerId ? <div className="mt-4 rounded-xl border border-dashed border-line p-4"><p className="text-xs font-medium">{t('analysisDesk.unboundTitle')}</p><p className="mt-2 text-xs leading-5 text-muted">{t('analysisDesk.unboundDescription')}</p></div> : result?.error ? <p role="alert" className="mt-4 text-xs text-warning">{t('analysis.analyzerError')}</p> : !result ? <p className="mt-4 text-xs text-muted">{t(engine.running ? 'analysis.loading' : 'analysis.waiting')}</p> : <>
            <div className="mt-5 border-t border-line pt-4"><p className="text-[10px] uppercase tracking-wider text-muted">{t('analysisDesk.directionEstimate')}</p><p className="mt-1.5 text-xs font-medium" data-testid="analysis-signal">{signalText(result)}</p></div>
            <div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-xl border border-accent/20 bg-accent/5 p-4"><p className="mb-2 flex items-center gap-1.5 text-xs text-accent"><ArrowUpRight size={16} />{t('analysis.up')}</p><AnalysisPercentage large value={estimate?.up ?? null} sampleSize={estimate?.sampleSize ?? 0} confidence={estimate?.confidence ?? 'low'} testId="analysis-up" /></div><div className="rounded-xl border border-pink/20 bg-pink/5 p-4"><p className="mb-2 flex items-center gap-1.5 text-xs text-pink"><ArrowDownRight size={16} />{t('analysis.down')}</p><AnalysisPercentage large value={estimate?.down ?? null} sampleSize={estimate?.sampleSize ?? 0} confidence={estimate?.confidence ?? 'low'} testId="analysis-down" /></div></div>
            <p className="mt-3 text-[10px] leading-5 text-muted">{estimate ? t('analysisDesk.targetHint') : t(result.selectedSignal ? 'analysis.noCohort' : 'analysis.noSignalEstimate')}</p>
            {result.selectedSignal && <PriceLevels provider={provider} symbol={symbol} direction={result.selectedSignal.direction} entry={result.selectedSignal.entry} stopLoss={result.selectedSignal.stopLoss} takeProfit={result.selectedSignal.takeProfit}/>}
            <dl className="mt-4 grid grid-cols-3 gap-3 rounded-xl border border-line p-3 text-[10px]"><div><dt className="mb-2 text-muted">{t(stats?.scope === 'allSetups' ? 'analysis.allSetupsWinRate' : 'analysis.sameSetupWinRate')}</dt><dd><AnalysisPercentage value={stats?.winRate ?? null} sampleSize={stats?.sampleSize ?? 0} confidence={stats?.confidence ?? 'low'} testId="analysis-win-rate" /></dd></div><div><dt className="text-muted">{t('analysis.confluence')}</dt><dd className="mt-2 font-mono text-sm">{result.currentAnalysis?.score ?? 0}<span className="text-[10px] text-muted"> / 100</span></dd></div><div><dt className="text-muted">{t('analysis.avgR')}</dt><dd className="mt-2 font-mono text-sm">{stats?.avgR == null ? '—' : `${stats.avgR.toFixed(2)} R`}</dd></div></dl>
            {lastClose !== undefined && result.currentAnalysis && <StrategyContext overlays={result.currentAnalysis.overlays} closePrice={lastClose} />}
            <p className="mt-4 text-[10px] text-muted">{t('analysis.history')}: {t(result.cacheHit ? 'analysis.cached' : 'analysis.calculated')}</p>
          </>}
        </Card>;
      })}</div>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5"><div className="flex max-w-2xl items-start gap-3"><ShieldCheck size={20} className="mt-0.5 shrink-0 text-accent" /><div><h2 className="text-sm font-semibold">{t('analysisDesk.discipline')}</h2><p className="mt-2 text-xs leading-5 text-muted">{t('analysisDesk.disciplineHint')}</p></div></div><Button onClick={() => setPage('dailyPlan')}>{t('analysisDesk.openPlan')}</Button></Card>
      <details className="rounded-xl border border-line bg-panel" data-testid="analysis-comparison-panel"><summary className="cursor-pointer p-5 text-sm font-medium">{t('analysisDesk.comparisonToggle')}</summary><p className="px-5 pb-4 text-xs leading-5 text-muted">{t('analysis.bestHint')}</p><div className="overflow-x-auto"><DataTable compact className="w-full min-w-[740px] text-left text-xs" data-testid="analysis-comparison"><thead className="bg-canvas/30 text-[10px] text-muted"><tr>{['strategy', 'signal', 'directionLabel', 'up', 'down', 'winRate', 'avgR'].map(key => <th key={key} scope="col" className="px-4 py-3 font-medium">{t(`analysis.${key}`)}</th>)}</tr></thead><tbody>{context.strategies.filter(item=>item.strategy.id!==H1_M5_STRATEGY_ID||timeframe==='H1').map(item => { const result = resultMap.get(item.strategy.id); const stats = historicalSummary(result); const estimate = result?.estimate; const best = engine.result?.bestStrategyId === item.strategy.id; return <tr key={item.strategy.id} data-best={best} className={`border-t border-line ${best ? 'bg-accent/5' : ''}`}><th scope="row" className="max-w-44 break-words px-4 py-4 font-medium">{strategyText(item.strategy, language).name}{best && <span className="mt-1 block text-[10px] text-accent">{t('analysis.best')}</span>}</th><td className="px-4 py-4">{!item.config.analyzerId ? t('analysis.unbound') : result?.error ? t('analysis.failed') : signalText(result)}</td><td className="px-4 py-4"><AnalysisDirection direction={displayedDirection(result)} /></td><td className="px-4 py-4"><AnalysisPercentage value={estimate?.up ?? null} sampleSize={estimate?.sampleSize ?? 0} confidence={estimate?.confidence ?? 'low'} /></td><td className="px-4 py-4"><AnalysisPercentage value={estimate?.down ?? null} sampleSize={estimate?.sampleSize ?? 0} confidence={estimate?.confidence ?? 'low'} /></td><td className="px-4 py-4"><p className="mb-1 text-[9px] text-muted">{t(stats?.scope === 'allSetups' ? 'analysis.allSetups' : 'analysis.sameSetup')}</p><AnalysisPercentage value={stats?.winRate ?? null} sampleSize={stats?.sampleSize ?? 0} confidence={stats?.confidence ?? 'low'} /></td><td className="px-4 py-4 font-mono">{stats?.avgR == null ? '—' : stats.avgR.toFixed(2)}</td></tr>; })}</tbody></DataTable></div></details>
      <details className="rounded-xl border border-line bg-panel p-5"><summary className="cursor-pointer text-sm font-medium">{t('analysis.methodology')}</summary><div className="mt-3 space-y-3 text-xs leading-6 text-muted"><p>{t('analysisDesk.modelExplanation')}</p><p>{t('analysis.estimateFormula')}</p><p>{t('analysis.estimateMeaning')}</p><p>{t('analysis.confidenceHint')}</p><p>{t('analysis.backtestHint')}</p></div></details>
    </>}
  </section>;
}
