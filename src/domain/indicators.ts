import type { Candle } from '../../shared/charts';

export type IndicatorPoint = { time: number; value: number };

export function sma(candles: Candle[], period: number): IndicatorPoint[] {
  const out: IndicatorPoint[] = []; let sum = 0;
  candles.forEach((c, i) => {
    sum += c.close;
    if (i >= period) sum -= candles[i - period]!.close;
    if (i >= period - 1) out.push({ time: c.time, value: sum / period });
  });
  return out;
}

export function ema(candles: Candle[], period: number): IndicatorPoint[] {
  if (candles.length < period) return [];
  const k = 2 / (period + 1);
  let value = candles.slice(0, period).reduce((a, c) => a + c.close, 0) / period;
  const out: IndicatorPoint[] = [{ time: candles[period - 1]!.time, value }];
  for (let i = period; i < candles.length; i++) { value = candles[i]!.close * k + value * (1 - k); out.push({ time: candles[i]!.time, value }); }
  return out;
}

/** Bollinger bands (period, deviations): upper, middle, lower. */
export function bollinger(candles: Candle[], period = 20, deviations = 2): { upper: IndicatorPoint[]; middle: IndicatorPoint[]; lower: IndicatorPoint[] } {
  const upper: IndicatorPoint[] = [], middle: IndicatorPoint[] = [], lower: IndicatorPoint[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    const slice = candles.slice(i - period + 1, i + 1).map(c => c.close);
    const mean = slice.reduce((a, b) => a + b, 0) / period;
    const sd = Math.sqrt(slice.reduce((a, b) => a + (b - mean) ** 2, 0) / period);
    const time = candles[i]!.time;
    middle.push({ time, value: mean }); upper.push({ time, value: mean + deviations * sd }); lower.push({ time, value: mean - deviations * sd });
  }
  return { upper, middle, lower };
}

/** Session VWAP that restarts every UTC day. */
export function vwap(candles: Candle[]): IndicatorPoint[] {
  const out: IndicatorPoint[] = []; let day = -1, pv = 0, vol = 0;
  for (const c of candles) {
    const d = Math.floor(c.time / 86400);
    if (d !== day) { day = d; pv = 0; vol = 0; }
    const typical = (c.high + c.low + c.close) / 3, v = c.volume || 1;
    pv += typical * v; vol += v;
    out.push({ time: c.time, value: pv / vol });
  }
  return out;
}
