import { Card } from '../../components/ui';
import { useTranslation } from 'react-i18next';
import type { StrategyStats as Stats } from '../../../shared/strategies';

export function StrategyStats({ stats }: { stats: Stats }) {
  const { t, i18n } = useTranslation();
  const number = (value: number) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(value);
  return <Card variant="hud" className="rounded-2xl border border-line bg-panel p-5" aria-labelledby="strategy-stats-title" data-testid="strategy-statistics">
    <h3 id="strategy-stats-title" className="text-sm font-semibold">{t('strategies.statistics')}</h3>
    {!stats.tradeCount && <p className="mt-3 text-xs leading-5 text-muted">{t('strategies.noTrades')}</p>}
    <dl className="mt-5 grid grid-cols-2 gap-4">
      <div className="rounded-xl border border-line p-4"><dt className="text-[11px] text-muted">{t('strategies.closedTrades')}</dt><dd data-testid="strategy-closed-count" className="mt-2 text-2xl font-semibold tabular-nums">{stats.tradeCount}</dd><p data-testid="strategy-open-count" className="mt-2 text-[10px] leading-4 text-muted">{t('strategies.openTrades', { count: stats.openTradeCount })}</p></div>
      <div className="rounded-xl border border-line p-4"><dt className="text-[11px] text-muted">{t('strategies.winRate')}</dt><dd data-testid="strategy-win-rate" className="mt-2 text-2xl font-semibold tabular-nums">{stats.winRate === null ? '—' : `${number(stats.winRate)}%`}</dd><p className="mt-2 text-[10px] leading-4 text-muted">{t('strategies.winRateHint')}</p></div>
      <div className="rounded-xl border border-line p-4"><dt className="text-[11px] text-muted">{t('strategies.averageR')}</dt><dd data-testid="strategy-average-r" className="mt-2 text-2xl font-semibold tabular-nums">{stats.avgR === null ? '—' : `${number(stats.avgR)} R`}</dd><p className="mt-2 text-[10px] leading-4 text-muted">{t(stats.rSampleCount ? 'strategies.rSample' : 'strategies.noRiskData', { count: stats.rSampleCount })}</p><p className="mt-1 text-[10px] leading-4 text-muted">{t('strategies.averageRHint')}</p></div>
      <div className="rounded-xl border border-line p-4"><dt className="text-[11px] text-muted">{t('strategies.bestSession')}</dt><dd data-testid="strategy-best-session" className="mt-2 text-sm font-semibold">{stats.bestSession ? t(`strategies.sessionNames.${stats.bestSession.session}`) : '—'}</dd>{stats.bestSession ? <><p className="mt-2 text-lg font-semibold tabular-nums">{number(stats.bestSession.winRate)}%</p><p className="mt-1 text-[10px] leading-4 text-muted">{t('strategies.closedSample', { count: stats.bestSession.tradeCount })}</p></> : <p className="mt-2 text-[10px] leading-4 text-muted">{t('strategies.noSession')}</p>}<p className="mt-2 text-[10px] leading-4 text-muted">{t('strategies.bestSessionHint')}</p>{stats.missingSessionCount > 0 && <p data-testid="strategy-missing-sessions" className="mt-1 text-[10px] leading-4 text-muted">{t('strategies.missingSessions', { count: stats.missingSessionCount })}</p>}</div>
    </dl>
    <div className="mt-5 border-t border-line pt-4"><h4 className="text-xs font-medium">{t('strategies.profitFactor')}</h4><p className="mt-1 text-[10px] leading-5 text-muted">{t('strategies.profitFactorHint')}</p>
      {!stats.profitFactors.length ? <p className="mt-2 text-sm text-muted">—</p> : <dl className="mt-3 space-y-2">{stats.profitFactors.map(row => <div key={row.currency} className="flex items-center justify-between gap-4 rounded-lg bg-canvas/40 px-3 py-2.5"><dt className="text-xs text-muted">{row.currency}<span className="ml-2 text-[10px]">{t('strategies.closedSample', { count: row.tradeCount })}</span></dt><dd data-testid={`strategy-pf-${row.currency}`} className="text-right text-sm font-medium tabular-nums">{row.state === 'finite' && row.profitFactor !== null ? number(row.profitFactor) : row.state === 'noLosses' ? `∞ · ${t('strategies.noLosses')}` : t('strategies.noProfitLoss')}</dd></div>)}</dl>}
    </div>
  </Card>;
}
