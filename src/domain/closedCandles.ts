import type { Candle } from '../../shared/charts.js';

const fields = ['time', 'open', 'high', 'low', 'close', 'volume'] as const;
/** REST completion is evaluated at request time, not response-arrival time. */
export function completedHistory(candles: readonly Candle[], interval: number, requestedAt: number): Candle[] {
  if (!Number.isSafeInteger(interval) || interval <= 0 || !Number.isSafeInteger(requestedAt) || requestedAt < 0) throw new Error('VALIDATION_ERROR');
  return candles.filter(candle => candle.time + interval <= requestedAt);
}
/** Only pass confirmed bars here. Repeated identical closes preserve identity so
 * React consumers do not restart a background replay on an unchanged series.
 */
export function mergeClosedCandles(previous: Candle[], incoming: readonly Candle[], limit = 1500): Candle[] {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10000) throw new Error('VALIDATION_ERROR');
  if (!incoming.length) return previous;
  const merged = new Map(previous.map(candle => [candle.time, candle]));
  for (const candle of incoming) merged.set(candle.time, candle);
  const next = [...merged.values()].sort((a, b) => a.time - b.time).slice(-limit);
  return next.length === previous.length && next.every((candle, i) => fields.every(field => candle[field] === previous[i][field])) ? previous : next;
}
