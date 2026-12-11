import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Select, Input } from '../../components/ui';
import type { SessionSettings } from '../../../shared/archive';
import { timeframeSeconds, type Candle, type ChartTimeframe, type MarketProviderId } from '../../../shared/charts';
import { runTrendTimeMachine, type TimeMachineResult } from '../../domain/trendTimeMachine';
import { newsBlackouts } from '../../domain/newsBlackout';

const markets: { provider: MarketProviderId; symbol: string }[] = [
  { provider: 'forex', symbol: 'EURUSD' }, { provider: 'forex', symbol: 'GBPUSD' }, { provider: 'forex', symbol: 'USDJPY' },
  { provider: 'forex', symbol: 'XAUUSD' }, { provider: 'binance', symbol: 'BTCUSDT' }, { provider: 'binance', symbol: 'ETHUSDT' },
];
const MAX_BARS = 5000;

/** Replays the Trend Pullback model on long closed history and resamples the
 * resulting trades 10,000 times. Read-only: no orders, no saved changes. */
export function TrendTimeMachine({ sessions }: { sessions: SessionSettings }) {
  const { t } = useTranslation();
  const [market, setMarket] = useState('forex:EURUSD');
  const [timeframe, setTimeframe] = useState<ChartTimeframe>('H1');
  const [chunks, setChunks] = useState(2);
  const [cost, setCost] = useState('0.1');
  const [sessionFilter, setSessionFilter] = useState(true);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [result, setResult] = useState<TimeMachineResult | null>(null);

  async function run() {
    const [provider, symbol] = market.split(':') as [MarketProviderId, string];
    const costR = Number(cost.replace(',', '.'));
    if (!Number.isFinite(costR) || costR < 0 || costR > 1) { setError(t('timeMachine.badCost')); return; }
    setBusy(true); setError(''); setResult(null);
    try {
      const step = timeframeSeconds[timeframe], now = Math.floor(Date.now() / 1000);
      const byTime = new Map<number, Candle>();
      let to = Math.floor(now / step) * step;
      for (let i = 0; i < chunks; i++) {
        const from = to - (MAX_BARS - 1) * step;
        const response = await window.desktop.invoke('chart:history', { provider, symbol, timeframe, from, to });
        if (!response.ok) { setError(t(`timeMachine.errors.${response.error}`, { defaultValue: t('timeMachine.errors.generic') })); return; }
        for (const c of response.value) if (c.time + step <= now) byTime.set(c.time, { time: c.time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume });
        to = from - step;
      }
      const candles = [...byTime.values()].sort((a, b) => a.time - b.time).slice(-10_000);
      if (candles.length < 300) { setError(t('timeMachine.tooFew')); return; }
      let blackouts: { from: number; to: number }[] = [];
      try {
        const day = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);
        const news = await window.desktop.invoke('news:list', { dateFrom: day(candles[0].time), dateTo: day(candles.at(-1)!.time) });
        if (news.ok) blackouts = newsBlackouts(news.value.events, symbol);
      } catch { /* Optional filter. */ }
      await new Promise(resolve => setTimeout(resolve, 0));
      setResult(runTrendTimeMachine(candles, { sessions, requireKillzone: sessionFilter, blackouts, costR, runs: 10_000 }));
    } catch { setError(t('timeMachine.errors.generic')); } finally { setBusy(false); }
  }

  const s = result?.stats, mc = result?.monteCarlo;
  const n = (v: number | null | undefined, d = 2) => v == null || !Number.isFinite(v) ? '—' : v.toFixed(d);
  const date = (v: number | null) => v == null ? '—' : new Date(v * 1000).toLocaleDateString();
  const verdict = !s ? null : (s.wins + s.losses) < 30 ? 'small' : (s.avgR ?? 0) > 0.2 && (s.profitFactor ?? 0) > 1.2 && (mc?.lossProbability ?? 100) < 20 ? 'positive' : (s.avgR ?? 0) > 0 ? 'weak' : 'negative';
  return <div className="mt-3 space-y-4 text-sm" data-testid="trend-time-machine">
    <p className="text-muted">{t('timeMachine.intro')}</p>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      <label className="space-y-1 text-xs text-muted"><span>{t('timeMachine.market')}</span><Select aria-label={t('timeMachine.market')} value={market} onChange={e => setMarket(e.target.value)}>{markets.map(m => <option key={m.symbol} value={`${m.provider}:${m.symbol}`}>{m.symbol}</option>)}</Select></label>
      <label className="space-y-1 text-xs text-muted"><span>{t('timeMachine.timeframe')}</span><Select aria-label={t('timeMachine.timeframe')} value={timeframe} onChange={e => setTimeframe(e.target.value as ChartTimeframe)}><option value="M15">M15</option><option value="H1">H1</option></Select></label>
      <label className="space-y-1 text-xs text-muted"><span>{t('timeMachine.depth')}</span><Select aria-label={t('timeMachine.depth')} value={chunks} onChange={e => setChunks(Number(e.target.value))}><option value={1}>5 000</option><option value={2}>10 000</option></Select></label>
      <label className="space-y-1 text-xs text-muted"><span>{t('timeMachine.cost')}</span><Input aria-label={t('timeMachine.cost')} inputMode="decimal" value={cost} onChange={e => setCost(e.target.value)} /></label>
      <label className="flex items-end gap-2 pb-2 text-xs"><input type="checkbox" checked={sessionFilter} onChange={e => setSessionFilter(e.target.checked)} />{t('timeMachine.sessions')}</label>
    </div>
    <Button variant="primary" disabled={busy} onClick={() => void run()}>{busy ? t('timeMachine.running') : t('timeMachine.run')}</Button>
    {error && <p role="alert" className="text-loss">{error}</p>}
    {result && s && <>
      <p className="text-xs text-muted">{t('timeMachine.period', { from: date(result.from), to: date(result.to), candles: result.candles })}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          [t('timeMachine.trades'), `${s.wins + s.losses}${s.open ? ` (+${s.open})` : ''}`],
          [t('timeMachine.winRate'), s.winRate == null ? '—' : `${n(s.winRate, 1)}%`],
          [t('timeMachine.avgR'), n(s.avgR)],
          [t('timeMachine.totalR'), n(s.totalR, 1)],
          [t('timeMachine.profitFactor'), n(s.profitFactor)],
          [t('timeMachine.drawdown'), `${n(s.maxDrawdownR, 1)} R`],
          ...(mc ? [[t('timeMachine.mcTotal'), `${n(mc.totalR[0], 1)} / ${n(mc.totalR[1], 1)} / ${n(mc.totalR[2], 1)}`], [t('timeMachine.mcLoss'), `${n(mc.lossProbability, 1)}%`]] : []),
        ].map(([label, value]) => <div key={label} className="rounded-xl border border-line p-3"><div className="text-[11px] text-muted">{label}</div><div className="mt-1 text-lg font-semibold">{value}</div></div>)}
      </div>
      {mc && <p className="text-xs text-muted">{t('timeMachine.mcNote', { dd5: n(mc.maxDrawdownR[1], 1), dd95: n(mc.maxDrawdownR[2], 1) })}</p>}
      {verdict && <p className={verdict === 'positive' ? 'text-profit' : verdict === 'negative' ? 'text-loss' : 'text-warning'}>{t(`timeMachine.verdict.${verdict}`)}</p>}
      {result.trades.length > 0 && <div className="max-h-64 overflow-auto rounded-xl border border-line"><table className="w-full text-xs"><thead className="text-muted"><tr><th className="p-2 text-left">{t('timeMachine.time')}</th><th className="p-2 text-left">{t('timeMachine.side')}</th><th className="p-2 text-right">{t('timeMachine.entry')}</th><th className="p-2 text-right">SL</th><th className="p-2 text-right">TP</th><th className="p-2 text-right">R</th></tr></thead>
        <tbody>{result.trades.slice(-40).reverse().map(tr => <tr key={tr.time} className="border-t border-line"><td className="p-2">{new Date(tr.time * 1000).toLocaleString()}</td><td className="p-2">{tr.direction.toUpperCase()}</td><td className="p-2 text-right">{tr.entry.toPrecision(6)}</td><td className="p-2 text-right">{tr.stop.toPrecision(6)}</td><td className="p-2 text-right">{tr.target.toPrecision(6)}</td><td className={`p-2 text-right ${tr.outcome === 'win' ? 'text-profit' : tr.outcome === 'loss' ? 'text-loss' : 'text-muted'}`}>{tr.outcome === 'open' ? t('timeMachine.open') : n(tr.r, 1)}</td></tr>)}</tbody></table></div>}
    </>}
    <p className="text-xs text-muted">{t('timeMachine.disclaimer')}</p>
  </div>;
}
