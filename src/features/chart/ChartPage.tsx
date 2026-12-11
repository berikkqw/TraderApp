import { Button, Card } from '../../components/ui';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChartContext, ChartError } from '../../../shared/charts';
import { getActiveSessions } from '../../domain/sessions';
import { useAppStore } from '../../store/app';
import { ChartPane } from './ChartPane';
import { ChartErrorNotice, buttonClass } from './common';

function countdown(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
export function ChartPage() {
  const { t } = useTranslation();
  const [layout, setLayout] = useState<1 | 2 | 4>(1);
  const [context, setContext] = useState<ChartContext | null>(null);
  const [error, setError] = useState<ChartError | null>(null);
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  const setPage = useAppStore(state => state.setPage);
  const load = useCallback(async () => {
    setError(null);
    try { const result = await window.desktop.invoke('chart:context', undefined); if (result.ok) setContext(result.value); else setError(result.error); }
    catch { setError('CHART_FAILED'); }
  }, []);
  useEffect(() => { void load(); const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000); return () => window.clearInterval(timer); }, [load]);
  const active = context ? getActiveSessions(now, context.sessions) : [];
  return <div className="mt-7 space-y-5" data-testid="chart-page">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2" role="group" aria-label={t('chart.layout')}><span className="mr-1 text-xs text-muted">{t('chart.layout')}</span>{([1, 2, 4] as const).map(value => <Button key={value} type="button" data-testid={`chart-layout-${value}`} aria-pressed={layout === value} className={`${buttonClass} ${layout === value ? 'border-accent/40 bg-accent/10 text-accent' : ''}`} onClick={() => setLayout(value)}>{value}</Button>)}</div>
      <Button type="button" onClick={() => setPage('settings')} className={buttonClass}>{t('chart.sessionSettings')}</Button>
    </div>
    <Card variant="hud" className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-line bg-panel px-4 py-3 text-xs" data-testid="chart-active-sessions"><span className="text-muted">{t('chart.activeSessions')}</span>{active.length ? active.map(session => <span key={session.name} className="text-accent">{t(`archive.sessionValues.${session.name}`)} · {t('chart.endsIn', { time: countdown(session.remainingSeconds) })}</span>) : <span className="text-muted">{t('chart.noActiveSession')}</span>}<p className="basis-full text-[10px] text-muted">{t('chart.sessionHint')}</p></Card>
    <ChartErrorNotice error={error} />{error && <Button type="button" className={buttonClass} onClick={() => void load()}>{t('chart.refresh')}</Button>}
    {!context && !error && <p role="status" className="text-sm text-muted">{t('chart.loading')}</p>}
    {context && <div className={`grid items-start gap-4 ${layout === 1 ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>{Array.from({ length: layout }, (_, index) => <ChartPane key={index} index={index} context={context} />)}</div>}
    <p className="text-xs leading-5 text-muted">{t('chart.dataHint')}</p>
    <p className="text-[10px] text-muted">TradingView Lightweight Charts™ · Copyright (с) 2025 TradingView, Inc. <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer" className="underline hover:text-accent">TradingView</a></p>
  </div>;
}
