import { describe, expect, it } from 'vitest';
import type { AnalyticsTrade } from '../../shared/archive.js';
import { calculateArchivePerformance } from './archivePerformance.js';

const trade = (id: string, pnlMinor: number, fields: Partial<AnalyticsTrade> = {}): AnalyticsTrade => ({
  id, accountId: 'account', currency: 'USD', pnlMinor, initialRiskMinor: null,
  closedAt: '2026-10-13T10:00:00.000Z', mistakeIds: [], ...fields,
});
describe('calculateArchivePerformance', () => {
  it('returns explicit empty states', () => {
    expect(calculateArchivePerformance([])).toEqual({ tradeCount: 0, wins: 0, losses: 0, breakeven: 0, winRate: null, avgR: null, rSampleCount: 0, currencies: [] });
  });
  it('uses closed-trade counts including breakeven and historical risk samples', () => {
    const result = calculateArchivePerformance([
      trade('1', 2000, { initialRiskMinor: 1000 }), trade('2', -1000, { initialRiskMinor: 1000 }), trade('3', 0),
    ]);
    expect(result).toMatchObject({ tradeCount: 3, wins: 1, losses: 1, breakeven: 1, avgR: 0.5, rSampleCount: 2 });
    expect(result.winRate).toBeCloseTo(100 / 3);
    expect(result.currencies).toEqual([{ currency: 'USD', tradeCount: 3, totalPnlMinor: 1000, grossProfitMinor: 2000,
      grossLossMinor: 1000, profitFactor: 2, profitFactorState: 'finite', maxDrawdownMinor: 1000 }]);
  });
  it('measures drawdown from zero through successive new peaks and recoveries', () => {
    const values = [-100, 300, -150, -100, 400, -200];
    const rows = values.map((pnl, index) => trade(String(index), pnl));
    expect(calculateArchivePerformance(rows).currencies[0]).toMatchObject({ totalPnlMinor: 150, maxDrawdownMinor: 250 });
    expect(calculateArchivePerformance([...rows].reverse())).toEqual(calculateArchivePerformance(rows));
  });
  it('sorts by actual close instant then ID rather than input order or timestamp text', () => {
    const rows = [trade('a', -150, { closedAt: '2026-10-13T14:00:00+05:00' }),
      trade('b', 100, { closedAt: '2026-10-13T08:00:00Z' }), trade('c', 200, { closedAt: '2026-10-13T10:00:00Z' })];
    expect(calculateArchivePerformance(rows).currencies[0]!.maxDrawdownMinor).toBe(150);
    expect(calculateArchivePerformance([trade('b', 100), trade('a', -150)]).currencies[0]!.maxDrawdownMinor).toBe(150);
  });
  it('never uses another currency to fund or offset drawdown', () => {
    const result = calculateArchivePerformance([trade('1', 100000, { currency: 'KZT' }), trade('2', -100), trade('3', 50)]);
    expect(result.currencies).toEqual([
      { currency: 'USD', tradeCount: 2, totalPnlMinor: -50, grossProfitMinor: 50, grossLossMinor: 100, profitFactor: 0.5, profitFactorState: 'finite', maxDrawdownMinor: 100 },
      { currency: 'KZT', tradeCount: 1, totalPnlMinor: 100000, grossProfitMinor: 100000, grossLossMinor: 0, profitFactor: null, profitFactorState: 'noLosses', maxDrawdownMinor: 0 },
    ]);
  });
  it('combines same-currency accounts in the filtered curve', () => {
    expect(calculateArchivePerformance([trade('1', 100, { accountId: 'one' }), trade('2', -150, { accountId: 'two' })]).currencies[0])
      .toMatchObject({ totalPnlMinor: -50, maxDrawdownMinor: 150, tradeCount: 2 });
  });
  it.each([
    { pnl: [1, 2], state: 'noLosses', factor: null, drawdown: 0 },
    { pnl: [-1, -2], state: 'finite', factor: 0, drawdown: 3 },
    { pnl: [0, 0], state: 'noMovement', factor: null, drawdown: 0 },
  ])('handles $state without invalid numbers', ({ pnl, state, factor, drawdown }) => {
    expect(calculateArchivePerformance(pnl.map((value, index) => trade(String(index), value))).currencies[0])
      .toMatchObject({ profitFactorState: state, profitFactor: factor, maxDrawdownMinor: drawdown });
  });
  it('allows separate currencies at safe limits and rejects unsafe gross totals even if net cancels', () => {
    const maximum = Number.MAX_SAFE_INTEGER;
    expect(calculateArchivePerformance([trade('1', maximum), trade('2', -maximum), trade('3', maximum, { currency: 'EUR' })]).currencies[0])
      .toMatchObject({ totalPnlMinor: 0, maxDrawdownMinor: maximum });
    expect(() => calculateArchivePerformance([trade('1', maximum), trade('2', 1), trade('3', -maximum)])).toThrow('STATS_OVERFLOW');
    expect(() => calculateArchivePerformance([trade('1', -maximum), trade('2', -1)])).toThrow('STATS_OVERFLOW');
  });
  it.each([
    { pnlMinor: NaN }, { pnlMinor: Infinity }, { pnlMinor: 0.1 }, { pnlMinor: Number.MAX_SAFE_INTEGER + 1 },
    { initialRiskMinor: 0 }, { initialRiskMinor: -1 }, { initialRiskMinor: undefined }, { currency: 'ABC' },
    { closedAt: '2026-02-30T10:00:00Z' }, { closedAt: '2026-10-13T10:00:00' }, { mistakeIds: [''] }, { id: '' },
  ])('rejects malformed rows %j', fields => {
    expect(() => calculateArchivePerformance([trade('1', 1, fields as Partial<AnalyticsTrade>)])).toThrow('VALIDATION_ERROR');
  });
  it('rejects duplicate trade identities instead of double-counting joined rows', () => {
    expect(() => calculateArchivePerformance([trade('1', 100), trade('1', 100)])).toThrow('VALIDATION_ERROR');
  });
  it('returns the stable validation error for sparse tag arrays', () => {
    expect(() => calculateArchivePerformance([trade('1', 1, { mistakeIds: new Array<string>(1) })])).toThrowError(new Error('VALIDATION_ERROR'));
  });
  it('does not mutate frozen rows or array order', () => {
    const rows = Object.freeze([Object.freeze(trade('b', 1)), Object.freeze(trade('a', -1))]);
    expect(calculateArchivePerformance(rows).tradeCount).toBe(2);
    expect(rows[0].id).toBe('b');
  });
});
