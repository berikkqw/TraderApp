import type { Candle } from '../../../shared/charts';

/** Plain facts about a chart that help the user check their own reading. Nothing here suggests a trade. */
export type Trend = 'up' | 'down' | 'flat';
export interface Swing { index: number; time: number; price: number; high: boolean }
export interface TrendFacts { trend: Trend; highs: [number, number]; lows: [number, number] }
export interface PriceLevel { price: number; time: number; touches: number }

/** Turning points that `n` candles on both sides confirm; the unfinished candle is ignored. */
export function swings(candles: Candle[], n = 4): Swing[] {
  const out: Swing[] = [], end = candles.length - 1;
  for (let i = n; i + n < end; i++) {
    const c = candles[i]!; let high = true, low = true;
    for (let j = i - n; j <= i + n && (high || low); j++) {
      if (j === i) continue; const o = candles[j]!;
      if (o.high > c.high || (o.high === c.high && j < i)) high = false;
      if (o.low < c.low || (o.low === c.low && j < i)) low = false;
    }
    if (high) out.push({ index: i, time: c.time, price: c.high, high: true });
    if (low) out.push({ index: i, time: c.time, price: c.low, high: false });
  }
  return out;
}
export function averageRange(candles: Candle[], n = 14): number {
  const last = candles.slice(-n - 1, -1); return last.length ? last.reduce((s, c) => s + c.high - c.low, 0) / last.length : 0;
}
/** Rising highs and lows make an uptrend, falling ones a downtrend; anything mixed is sideways. */
export function readTrend(candles: Candle[]): TrendFacts | null {
  const all = swings(candles), highs = all.filter(s => s.high).slice(-2), lows = all.filter(s => !s.high).slice(-2);
  if (highs.length < 2 || lows.length < 2) return null;
  const [h1, h2] = [highs[0]!.price, highs[1]!.price], [l1, l2] = [lows[0]!.price, lows[1]!.price];
  return { trend: h2 > h1 && l2 > l1 ? 'up' : h2 < h1 && l2 < l1 ? 'down' : 'flat', highs: [h1, h2], lows: [l1, l2] };
}
/** Prices where the market turned more than once, closest to the current price: at most `side` above and below. */
export function findLevels(candles: Candle[], side = 2): PriceLevel[] {
  const price = candles[candles.length - 1]?.close, zone = averageRange(candles, 50) * 0.6; if (!price || !zone) return [];
  const groups: { sum: number; count: number; time: number; min: number }[] = [];
  for (const s of swings(candles.slice(-600), 3).sort((a, b) => a.price - b.price)) {
    const g = groups[groups.length - 1];
    if (g && s.price - g.min <= zone) { g.sum += s.price; g.count++; g.time = Math.min(g.time, s.time); } else groups.push({ sum: s.price, count: 1, time: s.time, min: s.price });
  }
  const levels = groups.filter(g => g.count > 1).map(g => ({ price: g.sum / g.count, time: g.time, touches: g.count }));
  // Two lines closer than a couple of candles read as one, so the nearer one stays.
  const spaced = (list: PriceLevel[]) => list.reduce<PriceLevel[]>((kept, l) => (kept.length < side && kept.every(k => Math.abs(k.price - l.price) >= zone * 3) ? [...kept, l] : kept), []);
  const above = spaced(levels.filter(l => l.price > price)), below = spaced(levels.filter(l => l.price <= price).reverse());
  return [...above.reverse(), ...below];
}
/** Planned profit divided by planned loss. */
export function riskReward(entry: number, target: number, stop: number): number | null {
  const risk = Math.abs(entry - stop); return risk > 0 ? Math.abs(target - entry) / risk : null;
}
