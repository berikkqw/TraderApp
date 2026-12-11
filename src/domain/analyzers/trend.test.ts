import { describe, expect, it } from 'vitest';
import type { Candle } from '../strategyAnalyzer.js';
import { validateAnalysisResult } from '../analysisPrimitives.js';
import { averageTrueRange, ema, inBlackout, trendAnalyzer, trendSetups } from './trend.js';
import { runTrendTimeMachine } from '../trendTimeMachine.js';
import { newsBlackouts, symbolCurrencies } from '../newsBlackout.js';

const start = Date.UTC(2026, 0, 5, 0) / 1000;
/** Deterministic uptrend with regular pullbacks on M15 bars. */
function series(direction: 1 | -1 = 1, bars = 900): Candle[] {
  const rows: Candle[] = []; let price = 1.1;
  for (let i = 0; i < bars; i++) {
    const wave = Math.sin(i / 6) * 0.0009, drift = direction * 0.00012;
    const open = price, close = Math.max(0.5, price + drift + wave * 0.35);
    const high = Math.max(open, close) + 0.0003, low = Math.min(open, close) - 0.0003;
    rows.push({ time: start + i * 900, open, high, low, close, volume: 100 }); price = close;
  }
  return rows;
}
const mirror = (rows: Candle[]) => rows.map(c => ({ ...c, open: 3 - c.open, close: 3 - c.close, high: 3 - c.low, low: 3 - c.high }));

describe('trend pullback analyzer', () => {
  it('computes EMA and ATR from closed values only', () => {
    expect(ema([1, 2, 3, 4], 2)).toEqual([NaN, 1.5, 2.5, 3.5]);
    const atr = averageTrueRange(series(1, 40), 14); expect(atr.slice(0, 14).every(Number.isNaN)).toBe(true); expect(atr[14]).toBeGreaterThan(0);
  });
  it('finds buy setups in an uptrend and sells in the mirror image', () => {
    const up = trendSetups(series(1), { requireKillzone: false }).setups;
    expect(up.length).toBeGreaterThan(0); expect(up.every(s => s.direction === 'buy' && s.stop < s.entry)).toBe(true);
    const down = trendSetups(mirror(series(1)), { requireKillzone: false }).setups;
    expect(down.length).toBe(up.length); expect(down.every(s => s.direction === 'sell' && s.stop > s.entry)).toBe(true);
  });
  it('is causal: a prefix replay gives the same setups as one full pass', () => {
    const rows = series(1, 700), full = trendSetups(rows, { requireKillzone: false }).setups.map(s => s.index);
    const replay: number[] = [];
    for (let n = 1; n <= rows.length; n++) { const r = trendAnalyzer.analyze(rows.slice(0, n), { requireKillzone: false }); if (r.signals.length) replay.push(n - 1); }
    expect(replay).toEqual(full);
  });
  it('produces results that pass domain validation, with a pullback zone', () => {
    const rows = series(1), result = trendAnalyzer.analyze(rows, { requireKillzone: false });
    expect(() => validateAnalysisResult(result, rows, 'trend')).not.toThrow();
    expect(result.direction).toBe('bullish');
    expect(result.overlays.some(o => o.kind === 'pullback_bullish')).toBe(true);
  });
  it('limits signals to two per day and respects news blackouts and sessions', () => {
    const rows = series(1), setups = trendSetups(rows, { requireKillzone: false }).setups;
    const perDay = new Map<number, number>(); for (const s of setups) { const d = Math.floor(rows[s.index].time / 86400); perDay.set(d, (perDay.get(d) ?? 0) + 1); }
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(2);
    const all = [{ from: rows[0].time, to: rows.at(-1)!.time }];
    expect(trendSetups(rows, { requireKillzone: false, blackouts: all }).setups).toHaveLength(0);
    expect(inBlackout(10, 20, [{ from: 20, to: 30 }])).toBe(true); expect(inBlackout(10, 19, [{ from: 20, to: 30 }])).toBe(false);
    expect(trendSetups(rows).setups.length).toBeLessThanOrEqual(setups.length);
  });
  it('has no signals without 200+ bars of history', () => {
    expect(trendSetups(series(1, 150), { requireKillzone: false }).setups).toHaveLength(0);
  });
});

describe('trend time machine', () => {
  it('replays outcomes with stop-first ambiguity and costs', () => {
    const rows = series(1), result = runTrendTimeMachine(rows, { requireKillzone: false, costR: 0.1, runs: 500 });
    expect(result.trades.length).toBeGreaterThan(0);
    for (const t of result.trades) expect(t.outcome === 'win' ? t.r : t.outcome === 'loss' ? t.r : 0).toBe(t.outcome === 'win' ? 1.9 : t.outcome === 'loss' ? -1.1 : 0);
    expect(result.stats.wins + result.stats.losses + result.stats.open).toBe(result.trades.length);
    if (result.monteCarlo) { expect(result.monteCarlo.totalR[0]).toBeLessThanOrEqual(result.monteCarlo.totalR[2]); expect(result.monteCarlo.runs).toBe(500); }
  });
  it('is deterministic for a fixed seed', () => {
    const rows = series(1);
    expect(runTrendTimeMachine(rows, { requireKillzone: false, runs: 300 })).toEqual(runTrendTimeMachine(rows, { requireKillzone: false, runs: 300 }));
  });
});

describe('news blackouts', () => {
  it('maps symbols to currencies and builds ±30 minute windows for high impact only', () => {
    expect(symbolCurrencies('EURUSD')).toEqual(['EUR', 'USD']); expect(symbolCurrencies('XAUUSD')).toEqual(['XAU', 'USD']);
    expect(symbolCurrencies('BTCUSDT')).toEqual(['BTC', 'USD']); expect(symbolCurrencies('NAS100')).toEqual(['USD']);
    const at = '2026-12-05T13:30:00.000Z', t = Date.parse(at) / 1000;
    expect(newsBlackouts([{ scheduledAt: at, currency: 'USD', impact: 'high' }, { scheduledAt: at, currency: 'USD', impact: 'medium' }, { scheduledAt: at, currency: 'JPY', impact: 'high' }], 'EURUSD'))
      .toEqual([{ from: t - 1800, to: t + 1800 }]);
  });
});
