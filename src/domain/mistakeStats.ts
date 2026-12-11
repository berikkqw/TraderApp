import { currencies, type AccountCurrency } from '../../shared/accounts.js';
import type { AnalyticsTrade, MistakeAnalytics, MistakeTrendPoint } from '../../shared/archive.js';
import { safeStatsNumber, validateAnalyticsTrades, winRateGroup } from './archivePerformance.js';
import { parseTradeTimestamp, validateUtcOffset } from './tradeSessions.js';

interface Frequency { tradeCount: number; losingTradeCount: number; losses: Map<AccountCurrency, bigint> }
interface Trend { tradeCount: number; taggedTradeCount: number; tagCount: number; losses: Map<AccountCurrency, bigint> }
function moneyRows(values: ReadonlyMap<AccountCurrency, bigint>) {
  return currencies.filter(currency => values.has(currency)).map(currency => ({ currency, lossMinor: safeStatsNumber(values.get(currency)!) }));
}
function periodStart(at: string, period: 'week' | 'month', offset: number): number {
  const date = new Date(parseTradeTimestamp(at) + offset * 60_000);
  date.setUTCHours(0, 0, 0, 0);
  if (period === 'month') date.setUTCDate(1);
  else date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.getTime();
}

/** A tagged loss counts fully for each distinct mistake. Frequency costs are not additive.
 * Trend loss counts that trade once, regardless of how many mistake tags it has. */
export function calculateMistakeStats(trades: readonly AnalyticsTrade[], period: 'week' | 'month', utcOffsetMinutes = 0): MistakeAnalytics {
  validateAnalyticsTrades(trades);
  if (period !== 'week' && period !== 'month') throw new Error('VALIDATION_ERROR');
  const offset = validateUtcOffset(utcOffsetMinutes);
  const frequencies = new Map<string, Frequency>();
  const points = new Map<number, Trend>();
  const tagged: AnalyticsTrade[] = [], untagged: AnalyticsTrade[] = [];
  for (const trade of trades) {
    const tags = [...new Set(trade.mistakeIds)];
    (tags.length ? tagged : untagged).push(trade);
    const loss = trade.pnlMinor < 0 ? -BigInt(trade.pnlMinor) : 0n;
    for (const mistakeId of tags) {
      const frequency = frequencies.get(mistakeId) ?? { tradeCount: 0, losingTradeCount: 0, losses: new Map<AccountCurrency, bigint>() };
      frequency.tradeCount++;
      if (loss > 0n) frequency.losingTradeCount++;
      frequency.losses.set(trade.currency, (frequency.losses.get(trade.currency) ?? 0n) + loss);
      frequencies.set(mistakeId, frequency);
    }
    const at = periodStart(trade.closedAt, period, offset);
    const point = points.get(at) ?? { tradeCount: 0, taggedTradeCount: 0, tagCount: 0, losses: new Map<AccountCurrency, bigint>() };
    point.tradeCount++;
    if (tags.length) {
      point.taggedTradeCount++;
      point.tagCount += tags.length;
      point.losses.set(trade.currency, (point.losses.get(trade.currency) ?? 0n) + loss);
    }
    points.set(at, point);
  }

  const trend: MistakeTrendPoint[] = [];
  if (points.size) {
    const dates = [...points.keys()].sort((a, b) => a - b);
    const cursor = new Date(dates[0]!);
    const last = dates[dates.length - 1]!;
    while (cursor.getTime() <= last) {
      // A corrupt/extreme archive range cannot allocate an unbounded chart.
      if (trend.length >= 10_000) throw new Error('STATS_OVERFLOW');
      const point = points.get(cursor.getTime());
      trend.push({ period: cursor.toISOString().split('T')[0]!, tradeCount: point?.tradeCount ?? 0,
        taggedTradeCount: point?.taggedTradeCount ?? 0, tagCount: point?.tagCount ?? 0,
        losses: point ? moneyRows(point.losses) : [] });
      if (period === 'week') cursor.setUTCDate(cursor.getUTCDate() + 7);
      else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  }
  return {
    frequencies: [...frequencies.entries()].sort(([aId, a], [bId, b]) => b.tradeCount - a.tradeCount || (aId < bId ? -1 : aId > bId ? 1 : 0))
      .map(([mistakeId, value]) => ({ mistakeId, tradeCount: value.tradeCount, losingTradeCount: value.losingTradeCount, losses: moneyRows(value.losses) })),
    trend, withMistakes: winRateGroup(tagged), withoutMistakes: winRateGroup(untagged),
  };
}
