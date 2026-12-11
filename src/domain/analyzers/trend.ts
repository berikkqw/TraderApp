import type { AnalyzerOptions, Candle, NewsBlackout, SignalDirection, StrategyAnalyzer } from '../strategyAnalyzer.js';
import { emptyAnalysis, makeSignal, resolveAnalyzerOptions, validateCandles } from '../analysisPrimitives.js';
import { getActiveSessions } from '../sessions.js';

/** Fixed, documented parameters of the Trend Pullback model. */
export const TREND_SETTINGS = {
  fast: 20, mid: 50, slow: 200, atr: 14, slopeBars: 5, pullbackBars: 6, atrBase: 100,
  minAtrRatio: 0.5, maxAtrRatio: 2.5, stopAtr: 0.5, minRiskAtr: 0.5, maxRiskAtr: 3, maxSignalsPerDay: 2,
} as const;

/** Exponential moving average seeded with the simple average of the first period values. */
export function ema(values: readonly number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  if (values.length < period) return out;
  let sum = 0; for (let i = 0; i < period; i++) sum += values[i];
  let previous = sum / period; out[period - 1] = previous;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) { previous = values[i] * k + previous * (1 - k); out[i] = previous; }
  return out;
}

/** Wilder average true range. */
export function averageTrueRange(candles: readonly Candle[], period: number): number[] {
  const out = new Array<number>(candles.length).fill(NaN);
  if (candles.length <= period) return out;
  const tr = (i: number) => Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - candles[i - 1].close), Math.abs(candles[i].low - candles[i - 1].close));
  let sum = 0; for (let i = 1; i <= period; i++) sum += tr(i);
  let previous = sum / period; out[period] = previous;
  for (let i = period + 1; i < candles.length; i++) { previous = (previous * (period - 1) + tr(i)) / period; out[i] = previous; }
  return out;
}

export function inBlackout(start: number, end: number, blackouts: readonly NewsBlackout[]): boolean {
  return blackouts.some(b => start <= b.to && end >= b.from);
}

export interface TrendSetup { index: number; direction: SignalDirection; entry: number; stop: number; score: number; engulfing: boolean }

/** Every accepted setup in one causal pass. A decision at bar i reads only bars 0..i,
 * so this equals replaying growing prefixes (EMA seeds always start at bar 0). */
export function trendSetups(candles: readonly Candle[], input?: AnalyzerOptions) {
  validateCandles(candles);
  const o = resolveAnalyzerOptions(input), s = TREND_SETTINGS;
  const requireSession = input?.requireKillzone ?? true;
  const closes = candles.map(c => c.close);
  const e20 = ema(closes, s.fast), e50 = ema(closes, s.mid), e200 = ema(closes, s.slow), atr = averageTrueRange(candles, s.atr);
  const atrAverage = new Array<number>(candles.length).fill(NaN);
  let rolling = 0, count = 0;
  for (let i = 0; i < candles.length; i++) {
    if (Number.isFinite(atr[i])) { rolling += atr[i]; count++; }
    if (i - s.atrBase >= 0 && Number.isFinite(atr[i - s.atrBase])) { rolling -= atr[i - s.atrBase]; count--; }
    if (count >= s.atrBase) atrAverage[i] = rolling / count;
  }
  const step = candles.length > 1 ? candles[1].time - candles[0].time : 60;
  const trendAt = (i: number): SignalDirection | null => {
    if (i < s.slopeBars || ![e50[i], e200[i], e50[i - s.slopeBars]].every(Number.isFinite)) return null;
    if (e50[i] > e200[i] && e50[i] > e50[i - s.slopeBars] && candles[i].close > e200[i]) return 'buy';
    if (e50[i] < e200[i] && e50[i] < e50[i - s.slopeBars] && candles[i].close < e200[i]) return 'sell';
    return null;
  };
  const evaluate = (i: number): Omit<TrendSetup, 'index' | 'entry'> | null => {
    if (i < s.slow + s.pullbackBars || ![e20[i], e50[i], e200[i], atr[i], atrAverage[i]].every(Number.isFinite)) return null;
    const direction = trendAt(i); if (!direction) return null;
    const ratio = atr[i] / atrAverage[i];
    if (ratio < s.minAtrRatio || ratio > s.maxAtrRatio) return null;
    const c = candles[i], p = candles[i - 1], buy = direction === 'buy';
    let extreme = buy ? Infinity : -Infinity, touched = false, broken = false;
    for (let j = i - s.pullbackBars; j <= i; j++) {
      const b = candles[j];
      if (![e20[j], e50[j], atr[j]].every(Number.isFinite)) return null;
      extreme = buy ? Math.min(extreme, b.low) : Math.max(extreme, b.high);
      if (buy ? b.low <= e20[j] : b.high >= e20[j]) touched = true;
      if (buy ? b.close < e50[j] - s.stopAtr * atr[j] : b.close > e50[j] + s.stopAtr * atr[j]) broken = true;
    }
    if (!touched || broken) return null;
    const engulfing = buy ? c.close > c.open && p.close < p.open && c.close >= p.open && c.open <= p.close
      : c.close < c.open && p.close > p.open && c.close <= p.open && c.open >= p.close;
    const prior = candles.slice(i - 3, i);
    const breakOut = buy ? c.close > c.open && c.close > Math.max(...prior.map(b => b.high))
      : c.close < c.open && c.close < Math.min(...prior.map(b => b.low));
    if (!engulfing && !breakOut) return null;
    if (buy ? c.close <= e20[i] : c.close >= e20[i]) return null;
    const stop = extreme + (buy ? -1 : 1) * s.stopAtr * atr[i];
    const risk = buy ? c.close - stop : stop - c.close;
    if (!(risk >= s.minRiskAtr * atr[i] && risk <= s.maxRiskAtr * atr[i])) return null;
    if (requireSession && !getActiveSessions(c.time, o.sessions).some(x => x.name === 'london' || x.name === 'newYork')) return null;
    if (inBlackout(c.time, c.time + step, o.blackouts)) return null;
    const score = Math.min(95, 70 + (engulfing ? 10 : 0) + (breakOut ? 5 : 0) + (ratio >= 0.8 && ratio <= 1.5 ? 5 : 0));
    return { direction, stop, score, engulfing };
  };
  const perDay = new Map<number, number>();
  let lastAccepted = -Infinity;
  const setups: TrendSetup[] = [];
  for (let i = 0; i < candles.length; i++) {
    const candidate = evaluate(i);
    if (!candidate) continue;
    const day = Math.floor(candles[i].time / 86_400);
    if ((perDay.get(day) ?? 0) >= s.maxSignalsPerDay || i - lastAccepted <= s.pullbackBars) continue;
    perDay.set(day, (perDay.get(day) ?? 0) + 1); lastAccepted = i;
    setups.push({ index: i, entry: candles[i].close, ...candidate });
  }
  const lastIndex = candles.length - 1;
  return { setups, rr: o.rr, trend: lastIndex >= 0 ? trendAt(lastIndex) : null, e20, e50, e200 };
}

/** Trend Pullback: EMA 50/200 trend with a rising/falling EMA 50, a pullback into the
 * EMA 20–50 band that does not close beyond EMA 50 − 0.5 ATR, then an engulfing candle
 * or a close beyond the last three highs/lows. Stop beyond the pullback extreme plus
 * 0.5 ATR, target rr × risk. Filters: London/New York sessions (unless disabled),
 * ATR between 0.5× and 2.5× its 100-bar average, news blackouts, at most two signals
 * per UTC day and no repeat inside the pullback window. Closed candles only. */
export const trendAnalyzer: StrategyAnalyzer = {
  id: 'trend', name: 'Trend Pullback — EMA 20/50/200 + ATR',
  analyze(candles, input) {
    const result = emptyAnalysis(candles), s = TREND_SETTINGS;
    const { setups, rr, trend, e20, e50, e200 } = trendSetups(candles, input);
    const lastIndex = candles.length - 1, last = candles[lastIndex];
    for (const setup of setups.slice(-30)) {
      const c = candles[setup.index];
      result.overlays.push({ id: `trend:entry:${c.time}:${setup.direction}`, type: 'marker', kind: 'trend_pullback_entry', label: setup.engulfing ? 'Pullback · engulfing' : 'Pullback · breakout',
        time: c.time, price: c.close, direction: setup.direction === 'buy' ? 'bullish' : 'bearish', detectedIndex: setup.index, detectedAt: c.time });
    }
    const current = setups.at(-1);
    if (current && current.index === lastIndex) {
      const signal = makeSignal({ analyzerId: 'trend', kind: 'trend_pullback', direction: current.direction, barIndex: lastIndex, candles, stopLoss: current.stop, rr,
        score: current.score, reason: 'EMA 50/200 trend, pullback into the EMA 20–50 band, then an engulfing or breakout close; ATR, session and news filters passed.',
        id: `trend:pullback:${last.time}:${current.direction}` });
      if (signal) result.signals.push(signal);
    }
    if (last && trend && Number.isFinite(e20[lastIndex]) && Number.isFinite(e50[lastIndex])) {
      const low = Math.min(e20[lastIndex], e50[lastIndex]), high = Math.max(e20[lastIndex], e50[lastIndex]);
      if (low > 0 && high > low) result.overlays.push({ id: `trend:band:${trend}:${last.time}`, type: 'zone', kind: `pullback_${trend === 'buy' ? 'bullish' : 'bearish'}`,
        label: 'EMA 20–50', low, high, fromTime: candles[Math.max(0, lastIndex - s.pullbackBars)].time, toTime: last.time, active: true, detectedIndex: lastIndex, detectedAt: last.time });
      for (const [kind, values] of [['ema50', e50], ['ema200', e200]] as const) if (Number.isFinite(values[lastIndex]) && values[lastIndex] > 0)
        result.overlays.push({ id: `trend:${kind}:${last.time}`, type: 'level', kind, label: kind.toUpperCase(), price: values[lastIndex], fromTime: candles[Math.max(0, lastIndex - 50)].time, toTime: last.time, touches: 0, active: true, detectedIndex: lastIndex, detectedAt: last.time });
    }
    result.direction = result.signals[0] ? (result.signals[0].direction === 'buy' ? 'bullish' : 'bearish') : trend === 'buy' ? 'bullish' : trend === 'sell' ? 'bearish' : 'neutral';
    result.score = result.signals[0]?.score ?? (trend ? 40 : 0);
    return result;
  },
};
