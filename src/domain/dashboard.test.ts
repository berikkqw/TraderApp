import { describe, expect, it } from 'vitest';
import type { DashboardTrade } from '../../shared/dashboard';
import { aggregateDashboard, dashboardBounds } from './dashboard';

const now = Date.parse('2026-10-13T12:00:00Z');
const trade = (id: string, patch: Partial<DashboardTrade> = {}): DashboardTrade => ({ id, accountId: 'a', accountName: 'Main', currency: 'USD',
  symbol: 'EURUSD', side: 'buy', status: 'closed', openedAt: '2026-10-13T10:00:00Z', closedAt: '2026-10-13T11:00:00Z', pnlMinor: 10000,
  initialRiskMinor: 5000, strategyId: 'smc', strategyName: 'SMC', isPlanned: true, complianceFlags: [], requiredRulesMissed: 0, mistakeIds: [], needsReview: false, ...patch });
const aggregate = (rows: DashboardTrade[], accountId: string | null = null) => aggregateDashboard(rows, { accountId, range: 'today' }, now, 0);

describe('read-only dashboard presentation aggregation', () => {
  it('reports exact daily net P&L separately from the cumulative curve and currencies',()=>{
    const result=aggregate([trade('one'),trade('two',{pnlMinor:-2500}),trade('eur',{currency:'EUR',pnlMinor:1000})]);
    expect(result.currencies.find(c=>c.currency==='USD')?.days).toEqual([{label:'2026-10-13',value:75}]);
    expect(result.currencies.find(c=>c.currency==='EUR')?.days).toEqual([{label:'2026-10-13',value:10}]);
  });
  it('keeps empty data empty; zero activity is not 0% success or a fake chart', () => {
    const result = aggregateDashboard([], { accountId: null, range: 'all' }, now, 0, ['USD']);
    expect(result).toMatchObject({ tradeCount: 0, complianceRate: null, winRate: null, recent: [], previousFrom: null });
    expect(result.currencies[0]).toMatchObject({ totalPnlMinor: 0, curve: [], strategies: [], deltaPercent: null, trends: { trades: [], winRate: [], profitFactor: [], avgR: [] } });
  });
  it('uses the selected account for every monetary/count/discipline/feed widget', () => {
    const result = aggregate([trade('a'), trade('b', { accountId: 'b', pnlMinor: -99999, isPlanned: false, complianceFlags: ['UNPLANNED_TRADE'] })], 'a');
    expect(result).toMatchObject({ tradeCount: 1, plannedCount: 1, unplannedCount: 0, complianceRate: 100 });
    expect(result.currencies[0].totalPnlMinor).toBe(10000);
    expect(result.recent.map(row => row.id)).toEqual(['a']);
  });
  it('never combines amounts or profit factors across account currencies', () => {
    const result = aggregate([trade('u'), trade('e', { currency: 'EUR', pnlMinor: -3000 })]);
    expect(result.tradeCount).toBe(2);
    expect(result.currencies.map(row => [row.currency, row.totalPnlMinor, row.performance.currencies[0].profitFactor])).toEqual([['USD', 10000, null], ['EUR', -3000, 0]]);
  });
  it('uses closing date for closed performance, opening date for active executions and excludes future observations', () => {
    const result = aggregate([trade('closed', { openedAt: '2026-01-01T00:00:00Z' }), trade('old', { openedAt: '2026-10-11T00:00:00Z', closedAt: '2026-10-12T00:00:00Z' }),
      trade('open', { status: 'open', closedAt: null, pnlMinor: 99999 }), trade('future', { closedAt: '2026-10-14T00:00:00Z' })]);
    expect(result).toMatchObject({ tradeCount: 1, executedCount: 2 });
    expect(result.currencies[0].totalPnlMinor).toBe(10000);
    expect(result.recent.map(row => row.id)).toEqual(['closed', 'open']);
  });
  it('uses configured session date boundaries and equal-duration previous periods', () => {
    const result = dashboardBounds({ accountId: null, range: 'today' }, now, 300);
    expect(new Date(result.from!).toISOString()).toBe('2026-10-12T19:00:00.000Z');
    expect(result.to - result.from!).toBe(result.previousTo! - result.previousFrom!);
    expect(dashboardBounds({ accountId: null, range: '7d' }, now, 0).from).toBe(Date.parse('2026-10-07T00:00:00Z'));
    expect(dashboardBounds({ accountId: null, range: '30d' }, now, 0).from).toBe(Date.parse('2026-09-14T00:00:00Z'));
  });
  it('computes previous period delta without division by zero or signed-base confusion', () => {
    const previous = trade('prior', { openedAt: '2026-10-12T20:00:00Z', closedAt: '2026-10-12T23:00:00Z', pnlMinor: -5000 });
    expect(aggregate([trade('current'), previous]).currencies[0]).toMatchObject({ previousPnlMinor: -5000, deltaMinor: 15000, deltaPercent: 300 });
    expect(aggregate([trade('current')]).currencies[0].deltaPercent).toBeNull();
  });
  it('keeps BE in win-rate denominator and excludes pending/cancelled plans from execution discipline', () => {
    const result = aggregate([trade('win'), trade('loss', { pnlMinor: -5000 }), trade('be', { pnlMinor: 0 }),
      trade('pending', { status: 'planned', closedAt: null }), trade('cancel', { status: 'cancelled', closedAt: null })]);
    expect(result).toMatchObject({ wins: 1, losses: 1, breakeven: 1, executedCount: 3, plannedCount: 3 });
    expect(result.winRate).toBeCloseTo(100 / 3);
    expect(result.currencies[0].performance).toMatchObject({ avgR: 1 / 3, currencies: [{ profitFactor: 2, maxDrawdownMinor: 5000 }] });
  });
  it('reports unplanned trades, recorded compliance flags and unchecked required rules', () => {
    const result = aggregate([trade('good'), trade('unplanned', { isPlanned: false, complianceFlags: ['UNPLANNED_TRADE'] }),
      trade('bad', { complianceFlags: ['SL_MOVED'], requiredRulesMissed: 2 })]);
    expect(result).toMatchObject({ plannedCount: 2, unplannedCount: 1, ruleBreakCount: 3 });
    expect(result.complianceRate).toBeCloseTo(100 / 3);
  });
  it('attributes full losing trade cost to each tag once without subtracting winning trades', () => {
    const result = aggregate([trade('loss', { pnlMinor: -5000, mistakeIds: ['a', 'b', 'a'] }), trade('win', { mistakeIds: ['a'] })]);
    expect(result.currencies[0].mistakes).toEqual([{ id: 'a', lossMinor: 5000, tradeCount: 2 }, { id: 'b', lossMinor: 5000, tradeCount: 1 }]);
  });
  it('orders curves deterministically and includes real cumulative trend points only', () => {
    const result = aggregate([trade('later', { closedAt: '2026-10-13T11:00:00Z', pnlMinor: -2500 }), trade('earlier', { closedAt: '2026-10-13T10:30:00Z' })]);
    expect(result.currencies[0].curve).toEqual([{ label: '2026-10-13', value: 75 }]);
    expect(result.currencies[0].trends).toEqual({ trades: [1, 2], winRate: [100, 50], profitFactor: [4], avgR: [2, 0.75] });
  });
  it('bounds serialized series and the feed while retaining all trades in totals', () => {
    const rows = Array.from({ length: 400 }, (_, index) => trade(String(index), { openedAt: new Date(now - (401 - index) * 86400000).toISOString(), closedAt: new Date(now - (400 - index) * 86400000).toISOString() }));
    const result = aggregateDashboard(rows, { accountId: null, range: 'all' }, now, 0);
    expect(result.tradeCount).toBe(400); expect(result.recent).toHaveLength(8);
    expect(result.currencies[0].curve).toHaveLength(120); expect(result.currencies[0].curve.at(-1)?.value).toBe(40000);
    expect(result.currencies[0].trends.trades).toHaveLength(24);
  });
  it('rejects duplicate trades and unsafe money sums rather than silently rounding', () => {
    expect(() => aggregate([trade('same'), trade('same')])).toThrow('VALIDATION_ERROR');
    expect(() => aggregate([trade('a', { pnlMinor: Number.MAX_SAFE_INTEGER }), trade('b')])).toThrow('STATS_OVERFLOW');
    expect(() => aggregate([trade('a', { pnlMinor: NaN })])).toThrow('VALIDATION_ERROR');
  });
});
