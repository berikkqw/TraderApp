import { describe, expect, it } from 'vitest';
import type { StatsTrade } from '../../shared/strategies.js';
import { calculateStrategyStats } from './stats.js';

function trade(pnlMinor: number, overrides: Partial<StatsTrade> = {}): StatsTrade {
  return {
    id: 'trade',
    status: 'closed',
    currency: 'USD',
    pnlMinor,
    initialRiskMinor: null,
    session: null,
    ...overrides,
  };
}

describe('calculateStrategyStats', () => {
  it('returns explicit empty states without fabricating samples', () => {
    expect(calculateStrategyStats([])).toEqual({
      tradeCount: 0,
      openTradeCount: 0,
      wins: 0,
      losses: 0,
      breakeven: 0,
      winRate: null,
      avgR: null,
      rSampleCount: 0,
      profitFactors: [],
      bestSession: null,
      missingSessionCount: 0,
    });
  });

  it('counts net P&L, includes breakeven in win rate, and averages historical R', () => {
    const stats = calculateStrategyStats([
      trade(2000, { initialRiskMinor: 1000, session: 'london' }),
      trade(-1000, { initialRiskMinor: 1000, session: 'london' }),
      trade(0, { initialRiskMinor: 1000, session: 'london' }),
    ]);
    expect(stats).toMatchObject({ tradeCount: 3, wins: 1, losses: 1, breakeven: 1, rSampleCount: 3 });
    expect(stats.winRate).toBeCloseTo(100 / 3);
    expect(stats.avgR).toBeCloseTo(1 / 3);
    expect(stats.profitFactors).toEqual([{
      currency: 'USD', tradeCount: 3, grossProfitMinor: 2000, grossLossMinor: 1000, profitFactor: 2, state: 'finite',
    }]);
    expect(stats.bestSession).toMatchObject({ session: 'london', tradeCount: 3 });
    expect(stats.bestSession?.winRate).toBeCloseTo(100 / 3);
  });

  it('uses each original risk and excludes missing risk from the R denominator', () => {
    const stats = calculateStrategyStats([
      trade(2000, { initialRiskMinor: 1000 }),
      trade(-1000, { initialRiskMinor: 2000 }),
      trade(0, { initialRiskMinor: 1000 }),
      trade(100_000),
    ]);
    expect(stats.avgR).toBe(0.5);
    expect(stats.rSampleCount).toBe(3);
    expect(stats.tradeCount).toBe(4);
    expect(stats.missingSessionCount).toBe(4);
    expect(stats.bestSession).toBeNull();
  });

  it('counts open trades separately and excludes them from every performance sample', () => {
    const open = trade(9000, { status: 'open', initialRiskMinor: 1000, session: 'asia' });
    expect(calculateStrategyStats([open, trade(-1000)])).toMatchObject({
      tradeCount: 1, openTradeCount: 1, wins: 0, losses: 1, breakeven: 0,
      winRate: 0, avgR: null, rSampleCount: 0, bestSession: null, missingSessionCount: 1,
      profitFactors: [{ currency: 'USD', tradeCount: 1, grossProfitMinor: 0, grossLossMinor: 1000, profitFactor: 0 }],
    });
    expect(calculateStrategyStats([open])).toMatchObject({
      tradeCount: 0, openTradeCount: 1, winRate: null, avgR: null,
      profitFactors: [], bestSession: null, missingSessionCount: 0,
    });
  });

  it.each([
    { pnl: [100, 200], wins: 2, losses: 0, breakeven: 0, rate: 100, state: 'noLosses', factor: null },
    { pnl: [-100, -200], wins: 0, losses: 2, breakeven: 0, rate: 0, state: 'finite', factor: 0 },
    { pnl: [0, 0], wins: 0, losses: 0, breakeven: 2, rate: 0, state: 'noMovement', factor: null },
  ])('represents a $state history without Infinity or NaN', ({ pnl, wins, losses, breakeven, rate, state, factor }) => {
    const stats = calculateStrategyStats(pnl.map((value) => trade(value)));
    expect(stats).toMatchObject({ wins, losses, breakeven, winRate: rate });
    expect(stats.profitFactors[0]).toMatchObject({ state, profitFactor: factor });
    expect(JSON.stringify(stats)).not.toContain('Infinity');
  });

  it('keeps profit factors in separate currencies while R remains dimensionless', () => {
    const rows = [
      trade(10000, { currency: 'EUR', initialRiskMinor: 5000 }),
      trade(100, { currency: 'USD', initialRiskMinor: 50 }),
      trade(-10000, { currency: 'EUR', initialRiskMinor: 5000 }),
      trade(-50, { currency: 'USD', initialRiskMinor: 50 }),
    ];
    const stats = calculateStrategyStats(rows);
    expect(stats.avgR).toBe(0.25);
    expect(stats.profitFactors).toEqual([
      { currency: 'USD', tradeCount: 2, grossProfitMinor: 100, grossLossMinor: 50, profitFactor: 2, state: 'finite' },
      { currency: 'EUR', tradeCount: 2, grossProfitMinor: 10000, grossLossMinor: 10000, profitFactor: 1, state: 'finite' },
    ]);
    expect(calculateStrategyStats([...rows].reverse())).toEqual(stats);
  });

  it('chooses highest session win rate, excludes missing tags, and includes session breakeven', () => {
    const stats = calculateStrategyStats([
      trade(100, { session: 'asia' }), trade(0, { session: 'asia' }),
      trade(50, { session: 'london' }), trade(50, { session: 'london' }), trade(-50, { session: 'london' }),
      trade(1000), trade(1000), trade(1000),
    ]);
    expect(stats.bestSession).toEqual({ session: 'london', winRate: 2 / 3 * 100, tradeCount: 3 });
    expect(stats.missingSessionCount).toBe(3);
  });

  it('resolves equal session win rates by sample count before enum order', () => {
    const stats = calculateStrategyStats([
      trade(100, { session: 'asia' }), trade(-100, { session: 'asia' }),
      trade(100, { session: 'newYork' }), trade(100, { session: 'newYork' }),
      trade(-100, { session: 'newYork' }), trade(-100, { session: 'newYork' }),
    ]);
    expect(stats.bestSession).toEqual({ session: 'newYork', winRate: 50, tradeCount: 4 });
  });

  it('resolves equally sized session ties using documented enum order, independent of input order', () => {
    const rows = [trade(1, { session: 'other' }), trade(1, { session: 'overlap' }), trade(1, { session: 'london' })];
    expect(calculateStrategyStats(rows).bestSession).toEqual({ session: 'london', winRate: 100, tradeCount: 1 });
    expect(calculateStrategyStats(rows.reverse()).bestSession).toEqual({ session: 'london', winRate: 100, tradeCount: 1 });
  });

  it('selects a session with zero wins when it has tagged closed samples', () => {
    expect(calculateStrategyStats([
      trade(-1, { session: 'asia' }), trade(0, { session: 'london' }), trade(-1, { session: 'london' }),
    ]).bestSession).toEqual({ session: 'london', winRate: 0, tradeCount: 2 });
  });

  it('preserves small R contributions during cancellation of large gains and losses', () => {
    const stats = calculateStrategyStats([
      trade(Number.MAX_SAFE_INTEGER, { initialRiskMinor: 1, currency: 'USD' }),
      trade(1, { initialRiskMinor: 10, currency: 'EUR' }),
      trade(-Number.MAX_SAFE_INTEGER, { initialRiskMinor: 1, currency: 'USD' }),
    ]);
    expect(stats.avgR).toBeCloseTo(0.1 / 3, 15);
  });

  it('allows the exact safe integer boundary independently for each currency and sign', () => {
    const stats = calculateStrategyStats([
      trade(Number.MAX_SAFE_INTEGER), trade(-Number.MAX_SAFE_INTEGER),
      trade(Number.MAX_SAFE_INTEGER, { currency: 'KZT' }),
    ]);
    expect(stats.profitFactors[0]).toMatchObject({
      grossProfitMinor: Number.MAX_SAFE_INTEGER, grossLossMinor: Number.MAX_SAFE_INTEGER, profitFactor: 1,
    });
    expect(stats.profitFactors[1]).toMatchObject({ currency: 'KZT', grossProfitMinor: Number.MAX_SAFE_INTEGER });
  });

  it.each([1, -1])('rejects aggregate overflow even when each amount is safe (sign %s)', (sign) => {
    expect(() => calculateStrategyStats([
      trade(sign * Number.MAX_SAFE_INTEGER), trade(sign), trade(-sign * Number.MAX_SAFE_INTEGER),
    ])).toThrow('STATS_OVERFLOW');
  });

  it.each([NaN, Infinity, -Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1, '100', null, undefined])(
    'rejects invalid P&L %s', (pnl) => {
      expect(() => calculateStrategyStats([trade(pnl as number)])).toThrow('VALIDATION_ERROR');
    },
  );

  it.each([0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '100', undefined])(
    'rejects invalid non-null historical risk %s', (risk) => {
      expect(() => calculateStrategyStats([trade(100, { initialRiskMinor: risk as number })])).toThrow('VALIDATION_ERROR');
    },
  );

  it.each([
    { status: 'pending' }, { status: undefined },
    { currency: 'usd' }, { currency: 'XYZ' }, { currency: undefined },
    { session: 'unknown' }, { session: '' }, { session: undefined },
  ])('rejects malformed metadata %j', (fields) => {
    expect(() => calculateStrategyStats([trade(100, fields as Partial<StatsTrade>)])).toThrow('VALIDATION_ERROR');
  });

  it('validates open rows instead of silently accepting corrupt data', () => {
    expect(() => calculateStrategyStats([trade(NaN, { status: 'open' })])).toThrow('VALIDATION_ERROR');
    expect(() => calculateStrategyStats([trade(0, { status: 'open', initialRiskMinor: 0 })])).toThrow('VALIDATION_ERROR');
  });

  it.each([null, undefined, {}, [null], [undefined]])('rejects malformed input %j', (input) => {
    expect(() => calculateStrategyStats(input as readonly StatsTrade[])).toThrow('VALIDATION_ERROR');
  });

  it('does not mutate frozen input rows or arrays', () => {
    const rows = Object.freeze([
      Object.freeze(trade(200, { initialRiskMinor: 100, session: 'asia' })),
      Object.freeze(trade(-100, { initialRiskMinor: 100, session: 'asia' })),
    ]);
    expect(calculateStrategyStats(rows)).toMatchObject({ tradeCount: 2, avgR: 0.5 });
  });
});
