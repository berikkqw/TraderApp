import { describe, expect, it } from 'vitest';
import type { AnalyticsTrade } from '../../shared/archive.js';
import { calculateMistakeStats } from './mistakeStats.js';

const trade = (id: string, pnlMinor: number, mistakeIds: string[] = [], fields: Partial<AnalyticsTrade> = {}): AnalyticsTrade => ({
  id, accountId: 'account', currency: 'USD', pnlMinor, initialRiskMinor: null,
  closedAt: '2026-10-13T10:00:00.000Z', mistakeIds, ...fields,
});
describe('calculateMistakeStats', () => {
  it('returns empty comparison samples without misleading zero-percent win rates', () => {
    const empty = { tradeCount: 0, wins: 0, losses: 0, breakeven: 0, winRate: null };
    expect(calculateMistakeStats([], 'week')).toEqual({ frequencies: [], trend: [], withMistakes: empty, withoutMistakes: empty });
  });
  it('assigns full negative P&L to each distinct tag but counts trend loss once', () => {
    const stats = calculateMistakeStats([trade('1', -100, ['fomo', 'early', 'fomo']), trade('2', 50, ['fomo']), trade('3', 0, ['early'])], 'week');
    expect(stats.frequencies).toEqual([
      { mistakeId: 'early', tradeCount: 2, losingTradeCount: 1, losses: [{ currency: 'USD', lossMinor: 100 }] },
      { mistakeId: 'fomo', tradeCount: 2, losingTradeCount: 1, losses: [{ currency: 'USD', lossMinor: 100 }] },
    ]);
    expect(stats.trend).toEqual([{ period: '2026-10-12', tradeCount: 3, taggedTradeCount: 3, tagCount: 4, losses: [{ currency: 'USD', lossMinor: 100 }] }]);
    expect(stats.withMistakes).toMatchObject({ tradeCount: 3, wins: 1, losses: 1, breakeven: 1 });
    expect(stats.withMistakes.winRate).toBeCloseTo(100 / 3);
  });
  it('compares with/without mistakes including each group’s breakeven denominator', () => {
    const stats = calculateMistakeStats([trade('1', 10, ['a']), trade('2', 0, ['a']), trade('3', 10), trade('4', -10), trade('5', 0)], 'month');
    expect(stats.withMistakes).toEqual({ tradeCount: 2, wins: 1, losses: 0, breakeven: 1, winRate: 50 });
    expect(stats.withoutMistakes).toMatchObject({ tradeCount: 3, wins: 1, losses: 1, breakeven: 1 });
    expect(stats.withoutMistakes.winRate).toBeCloseTo(100 / 3);
    expect(stats.trend[0]).toMatchObject({ tradeCount: 5, taggedTradeCount: 2, tagCount: 2, losses: [{ currency: 'USD', lossMinor: 0 }] });
  });
  it('separates currencies in each frequency and trend without offsetting losses by wins', () => {
    const stats = calculateMistakeStats([trade('1', -100, ['a']), trade('2', -50000, ['a'], { currency: 'KZT' }), trade('3', 100000, ['a'])], 'month');
    expect(stats.frequencies[0]).toEqual({ mistakeId: 'a', tradeCount: 3, losingTradeCount: 2,
      losses: [{ currency: 'USD', lossMinor: 100 }, { currency: 'KZT', lossMinor: 50000 }] });
    expect(stats.trend[0]!.losses).toEqual(stats.frequencies[0]!.losses);
  });
  it('orders frequency by descending count then stable mistake ID', () => {
    const rows = [trade('1', -10, ['z', 'b', 'a']), trade('2', -10, ['z'])];
    expect(calculateMistakeStats(rows, 'week').frequencies.map(row => row.mistakeId)).toEqual(['z', 'a', 'b']);
    expect(calculateMistakeStats([...rows].reverse(), 'week')).toEqual(calculateMistakeStats(rows, 'week'));
  });
  it('uses Monday week starts, including Sunday and year boundaries', () => {
    const stats = calculateMistakeStats([
      trade('1', -1, ['a'], { closedAt: '2027-01-03T23:59:59.999Z' }),
      trade('2', -1, ['a'], { closedAt: '2027-01-04T00:00:00.000Z' }),
    ], 'week');
    expect(stats.trend.map(row => row.period)).toEqual(['2026-12-28', '2027-01-04']);
    expect(stats.trend.map(row => row.tradeCount)).toEqual([1, 1]);
  });
  it('applies fixed UTC offsets before weekly and monthly boundaries', () => {
    const row = trade('1', -10, ['a'], { closedAt: '2026-03-01T23:30:00Z' });
    expect(calculateMistakeStats([row], 'week', 60).trend[0]!.period).toBe('2026-03-02');
    expect(calculateMistakeStats([row], 'week', 0).trend[0]!.period).toBe('2026-02-23');
    const end = trade('2', -10, ['a'], { closedAt: '2026-01-31T23:00:00Z' });
    expect(calculateMistakeStats([end], 'month', 120).trend[0]!.period).toBe('2026-02-01');
    expect(calculateMistakeStats([end], 'month', -120).trend[0]!.period).toBe('2026-01-01');
  });
  it('zero-fills weekly gaps and retains periods containing only untagged trades', () => {
    const stats = calculateMistakeStats([trade('1', -10, ['a'], { closedAt: '2026-10-05T10:00:00Z' }),
      trade('2', -10, [], { closedAt: '2026-10-19T10:00:00Z' })], 'week');
    expect(stats.trend).toEqual([
      { period: '2026-10-05', tradeCount: 1, taggedTradeCount: 1, tagCount: 1, losses: [{ currency: 'USD', lossMinor: 10 }] },
      { period: '2026-10-12', tradeCount: 0, taggedTradeCount: 0, tagCount: 0, losses: [] },
      { period: '2026-10-19', tradeCount: 1, taggedTradeCount: 0, tagCount: 0, losses: [] },
    ]);
  });
  it('zero-fills monthly gaps across leap February without skipping months', () => {
    const stats = calculateMistakeStats([trade('1', -10, ['a'], { closedAt: '2024-01-31T23:00:00Z' }),
      trade('2', -10, ['a'], { closedAt: '2024-03-31T23:00:00Z' })], 'month');
    expect(stats.trend.map(row => row.period)).toEqual(['2024-01-01', '2024-02-01', '2024-03-01']);
    expect(stats.trend[1]!.tradeCount).toBe(0);
  });
  it('bounds extreme trend ranges instead of allocating an unbounded chart', () => {
    expect(() => calculateMistakeStats([trade('1', -1, ['a'], { closedAt: '1000-01-01T00:00:00Z' }),
      trade('2', -1, ['a'], { closedAt: '9999-01-01T00:00:00Z' })], 'week')).toThrow('STATS_OVERFLOW');
  });
  it('uses exact safe integer loss sums and rejects unsafe totals', () => {
    const maximum = Number.MAX_SAFE_INTEGER;
    expect(calculateMistakeStats([trade('1', -maximum, ['a']), trade('2', -maximum, ['a'], { currency: 'EUR' })], 'week').frequencies[0]!.losses)
      .toEqual([{ currency: 'USD', lossMinor: maximum }, { currency: 'EUR', lossMinor: maximum }]);
    expect(() => calculateMistakeStats([trade('1', -maximum, ['a']), trade('2', -1, ['a'])], 'week')).toThrow('STATS_OVERFLOW');
    expect(() => calculateMistakeStats([trade('1', -maximum, ['a']), trade('2', -1, ['b'])], 'week')).toThrow('STATS_OVERFLOW');
  });
  it.each([NaN, Infinity, 841, -841, 0.5])('rejects invalid trend UTC offsets %s', offset => {
    expect(() => calculateMistakeStats([], 'week', offset)).toThrow('VALIDATION_ERROR');
  });
  it('rejects malformed data and unsupported periods', () => {
    expect(() => calculateMistakeStats([trade('1', NaN)], 'week')).toThrow('VALIDATION_ERROR');
    expect(() => calculateMistakeStats([trade('1', 1, [''])], 'week')).toThrow('VALIDATION_ERROR');
    expect(() => calculateMistakeStats([trade('1', -1, new Array<string>(1))], 'week')).toThrowError(new Error('VALIDATION_ERROR'));
    expect(() => calculateMistakeStats([], 'day' as 'week')).toThrow('VALIDATION_ERROR');
  });
  it('does not mutate frozen input or duplicate tag arrays', () => {
    const row = Object.freeze({ ...trade('1', -10), mistakeIds: Object.freeze(['a', 'a']) });
    expect(calculateMistakeStats(Object.freeze([row]), 'week').frequencies[0]!.tradeCount).toBe(1);
    expect(row.mistakeIds).toEqual(['a', 'a']);
  });
});
