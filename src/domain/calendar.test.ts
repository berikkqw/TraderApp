import { describe, expect, it } from 'vitest';
import type { DailyAggregationTrade } from '../../shared/journalCalendar.js';
import { aggregateCalendarMonth, calendarDateAt, dayDateRange, monthDateRange, validateCalendarDate, validateCalendarMonth } from './calendar.js';

const trade = (id: string, pnlMinor: number, closedAt = '2026-10-13T12:00:00.000Z', fields: Partial<DailyAggregationTrade> = {}): DailyAggregationTrade => ({
  id, accountId: 'account', currency: 'USD', closedAt, pnlMinor, ...fields,
});

describe('aggregateCalendarMonth', () => {
  it('fills all dates while retaining an explicit empty summary', () => {
    const result = aggregateCalendarMonth('2026-10', [], 300);
    expect(result).toMatchObject({ month: '2026-10', tradeCount: 0, summaries: [] });
    expect(result.days).toHaveLength(31);
    expect(result.days[0]).toEqual({ date: '2026-10-01', tradeCount: 0, currencies: [] });
    expect(result.days[30]).toEqual({ date: '2026-10-31', tradeCount: 0, currencies: [] });
  });

  it.each([['2024-02', 29], ['2025-02', 28], ['2000-02', 29], ['1900-02', 28], ['2100-02', 28], ['2026-04', 30], ['2026-12', 31]])('includes correct dates in %s', (month, count) => {
    expect(aggregateCalendarMonth(month, []).days).toHaveLength(count);
  });

  it('sums net day P&L and counts traded breakeven days, excluding idle days', () => {
    const result = aggregateCalendarMonth('2026-10', [
      trade('1', 100), trade('2', -25), trade('3', -50, '2026-10-14T12:00:00Z'),
      trade('4', 50, '2026-10-15T01:00:00Z'), trade('5', -50, '2026-10-15T03:00:00Z'),
      trade('6', 0, '2026-10-16T12:00:00Z'),
    ]);
    expect(result.tradeCount).toBe(6);
    expect(result.days[12]).toEqual({ date: '2026-10-13', tradeCount: 2, currencies: [{ currency: 'USD', tradeCount: 2, pnlMinor: 75 }] });
    expect(result.summaries).toEqual([{ currency: 'USD', tradeCount: 6, pnlMinor: 25, winDays: 1, lossDays: 1, breakevenDays: 2,
      bestDay: { date: '2026-10-13', pnlMinor: 75 }, worstDay: { date: '2026-10-14', pnlMinor: -50 } }]);
  });

  it('selects best and worst from active days even if all values are negative or positive', () => {
    expect(aggregateCalendarMonth('2026-10', [trade('1', -100)]).summaries[0]).toMatchObject({
      bestDay: { date: '2026-10-13', pnlMinor: -100 }, worstDay: { date: '2026-10-13', pnlMinor: -100 },
    });
    expect(aggregateCalendarMonth('2026-10', [trade('1', 100)]).summaries[0]!.worstDay?.pnlMinor).toBe(100);
  });

  it('resolves tied best and worst days to the earliest date independent of input order', () => {
    const result = aggregateCalendarMonth('2026-10', [trade('b', 0, '2026-10-30T00:00:00Z'), trade('a', 0, '2026-10-01T00:00:00Z')]);
    expect(result.summaries[0]).toMatchObject({ bestDay: { date: '2026-10-01', pnlMinor: 0 }, worstDay: { date: '2026-10-01', pnlMinor: 0 }, breakevenDays: 2 });
  });

  it('keeps currencies separate and combines accounts only within one currency', () => {
    const result = aggregateCalendarMonth('2026-10', [trade('1', 100, undefined, { accountId: 'a' }),
      trade('2', -200, undefined, { accountId: 'b' }), trade('3', 50_000, undefined, { currency: 'KZT' })]);
    expect(result.days[12]!.currencies).toEqual([{ currency: 'USD', tradeCount: 2, pnlMinor: -100 }, { currency: 'KZT', tradeCount: 1, pnlMinor: 50_000 }]);
    expect(result.summaries).toMatchObject([{ currency: 'USD', pnlMinor: -100, lossDays: 1 }, { currency: 'KZT', pnlMinor: 50_000, winDays: 1 }]);
  });

  it('assigns actual close instants using the configured offset across both month edges', () => {
    const result = aggregateCalendarMonth('2026-10', [
      trade('a', 1, '2026-09-30T18:59:59.999Z'), trade('b', 2, '2026-09-30T19:00:00Z'),
      trade('c', 3, '2026-10-31T18:59:59.999Z'), trade('d', 4, '2026-10-31T19:00:00Z'),
    ], 300);
    expect(result.tradeCount).toBe(2);
    expect(result.days[0]!.currencies[0]!.pnlMinor).toBe(2);
    expect(result.days[30]!.currencies[0]!.pnlMinor).toBe(3);
    expect(result.summaries[0]!.pnlMinor).toBe(5);
  });

  it('handles negative and fractional-hour offsets without host locale effects', () => {
    expect(calendarDateAt('2026-01-01T02:00:00Z', -240)).toBe('2025-12-31');
    expect(calendarDateAt('2026-10-01T18:14:59Z', 345)).toBe('2026-10-01');
    expect(calendarDateAt('2026-10-01T18:15:00Z', 345)).toBe('2026-10-02');
    expect(calendarDateAt('2026-10-02T00:00:00+05:45', 345)).toBe('2026-10-02');
  });

  it('filters out valid dates outside the chosen month', () => {
    expect(aggregateCalendarMonth('2026-10', [trade('1', 999, '2026-09-01T00:00:00Z')]).tradeCount).toBe(0);
  });

  it('rejects duplicate IDs instead of counting duplicated joined rows', () => {
    expect(() => aggregateCalendarMonth('2026-10', [trade('same', 10), trade('same', 20)])).toThrow('VALIDATION_ERROR');
  });

  it.each([
    { id: '' }, { accountId: '' }, { currency: 'AUD' }, { pnlMinor: NaN }, { pnlMinor: Infinity }, { pnlMinor: 0.5 },
    { pnlMinor: Number.MAX_SAFE_INTEGER + 1 }, { closedAt: '2026-02-30T00:00:00Z' }, { closedAt: '2026-10-13T12:00:00' },
  ])('rejects malformed trade data %j', fields => {
    expect(() => aggregateCalendarMonth('2026-10', [trade('1', 1, undefined, fields as Partial<DailyAggregationTrade>)])).toThrow('VALIDATION_ERROR');
  });

  it('rejects sparse input with a stable error', () => {
    expect(() => aggregateCalendarMonth('2026-10', new Array<DailyAggregationTrade>(1))).toThrow('VALIDATION_ERROR');
  });

  it('detects unsafe daily and monthly integer sums without cross-currency overflow', () => {
    const limit = Number.MAX_SAFE_INTEGER;
    expect(() => aggregateCalendarMonth('2026-10', [trade('1', limit), trade('2', 1)])).toThrow('STATS_OVERFLOW');
    expect(() => aggregateCalendarMonth('2026-10', [trade('1', -limit), trade('2', -1, '2026-10-14T00:00:00Z')])).toThrow('STATS_OVERFLOW');
    expect(aggregateCalendarMonth('2026-10', [trade('1', limit), trade('2', limit, undefined, { currency: 'KZT' })]).summaries).toHaveLength(2);
  });

  it('does not mutate frozen inputs', () => {
    const rows = Object.freeze([Object.freeze(trade('b', 1)), Object.freeze(trade('a', -1))]);
    expect(aggregateCalendarMonth('2026-10', rows).tradeCount).toBe(2);
    expect(rows[0].id).toBe('b');
  });
});

describe('calendar civil date bounds', () => {
  it('returns UTC bounds with an exclusive end', () => {
    expect(monthDateRange('2024-02', 300)).toEqual({ start: '2024-01-31T19:00:00.000Z', end: '2024-02-29T19:00:00.000Z' });
    expect(dayDateRange('2024-02-29', -210)).toEqual({ start: '2024-02-29T03:30:00.000Z', end: '2024-03-01T03:30:00.000Z' });
    expect(monthDateRange('2026-12', 0)).toEqual({ start: '2026-12-01T00:00:00.000Z', end: '2027-01-01T00:00:00.000Z' });
  });
  it.each(['2026-2-03', '2026-02-30', '1900-02-29', '2026-13-01', '1899-12-31', '2026-00-01', '2026-10-00', '2026-10-13T00:00:00Z', '2026-10-13 '])('rejects invalid date %s', date => {
    expect(() => validateCalendarDate(date)).toThrow('VALIDATION_ERROR');
  });
  it.each(['2026-1', '2026-13', '2026-00', '1899-10', '2026-10-01'])('rejects invalid month %s', month => {
    expect(() => validateCalendarMonth(month)).toThrow('VALIDATION_ERROR');
  });
  it.each([-841, 841, 5.5, NaN])('rejects invalid offset %s', offset => {
    expect(() => aggregateCalendarMonth('2026-10', [], offset)).toThrow('VALIDATION_ERROR');
  });
  it('rejects offset-adjusted out-of-range years', () => {
    expect(() => calendarDateAt('1900-01-01T00:00:00Z', -60)).toThrow('VALIDATION_ERROR');
    expect(() => monthDateRange('1900-01', 60)).toThrow('VALIDATION_ERROR');
    expect(() => monthDateRange('9999-12', 0)).toThrow('VALIDATION_ERROR');
  });
});
