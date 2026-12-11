import { describe, expect, it } from 'vitest';
import type { BrokerTradeObservation, PlanMatchCandidate } from '../../shared/tradePlans.js';
import { evaluateTradeCompliance, matchTradeToPlans, normalizeTradeSymbol } from './tradeMatcher.js';

const plan: PlanMatchCandidate = {
  id: 'plan-1', accountId: 'account-1', symbol: 'XAUUSD', side: 'buy',
  createdAt: '2026-10-13T09:00:00.000Z', validUntil: '2026-10-13T10:00:00.000Z',
  entry: 2000, stopLoss: 1990, takeProfit: 2020, lots: 0.1,
  entryTolerance: 0.5, lotDeviationPercent: 5, status: 'planned',
};
const observed: BrokerTradeObservation = {
  accountId: 'account-1', symbol: 'XAUUSDm', side: 'buy', openedAt: '2026-10-13T09:15:00.000Z',
  entry: 2000.3, lots: 0.1, stopLoss: 1990, takeProfit: 2020,
};

describe('normalizeTradeSymbol', () => {
  it.each([
    [' XAUUSDm ', 'XAUUSD'], ['XAUUSD.', 'XAUUSD'], ['eurusd.m', 'EURUSD'], ['GBPUSDm.', 'GBPUSD'],
    ['USDJPY', 'USDJPY'], ['GOLD', 'XAUUSD'], ['GOLDm', 'XAUUSD'], ['silver.', 'XAGUSD'],
    ['US100Cash', 'NAS100'], ['US100Cashm', 'NAS100'], ['NAS100Cash.', 'NAS100'], ['US30Cash', 'US30'],
    ['BTCUSDm', 'BTCUSD'], ['BTCUSDT', 'BTCUSDT'], ['CUSTOM', 'CUSTOM'], ['CUSTOM.', 'CUSTOM.'],
    ['XAUUSD.pro', 'XAUUSD.PRO'], ['', ''],
  ])('normalizes %s to %s', (input, expected) => expect(normalizeTradeSymbol(input)).toBe(expected));
});

describe('matchTradeToPlans', () => {
  it('matches one account, symbol, direction, execution window, and absolute price distance', () => {
    expect(matchTradeToPlans(observed, [plan])).toEqual({
      kind: 'matched', planId: 'plan-1', candidatePlanIds: ['plan-1'], flags: [],
    });
  });

  it('supports broker aliases through explicit instrument mappings', () => {
    expect(matchTradeToPlans(
      { ...observed, symbol: 'GOLD.pro', canonicalSymbol: 'XAUUSD' },
      [{ ...plan, symbol: 'gold.m', canonicalSymbol: 'XAUUSD' }],
    ).kind).toBe('matched');
    expect(matchTradeToPlans({ ...observed, symbol: 'GOLD' }, [plan]).kind).toBe('matched');
  });

  it('keeps BTCUSD and BTCUSDT distinct', () => {
    expect(matchTradeToPlans({ ...observed, symbol: 'BTCUSD' }, [{ ...plan, symbol: 'BTCUSDT' }]).kind).toBe('unplanned');
  });

  it.each([
    { accountId: 'account-2' }, { symbol: 'EURUSD' }, { side: 'sell' as const },
    { openedAt: '2026-10-13T08:59:59.999Z' }, { openedAt: '2026-10-13T10:00:00.001Z' },
    { entry: 2000.500001 },
  ])('rejects mismatching observation fields %j', (changes) => {
    expect(matchTradeToPlans({ ...observed, ...changes }, [plan])).toEqual({
      kind: 'unplanned', planId: null, candidatePlanIds: [], flags: ['UNPLANNED_TRADE'],
    });
  });

  it.each(['2026-10-13T09:00:00.000Z', '2026-10-13T10:00:00.000Z', '2026-10-13T14:15:00+05:00'])(
    'includes the window boundaries and equivalent offset time %s', (openedAt) => {
      expect(matchTradeToPlans({ ...observed, openedAt }, [plan]).kind).toBe('matched');
    },
  );

  it('uses the execution window for late sync of expired plans', () => {
    expect(matchTradeToPlans(observed, [{ ...plan, status: 'expired' }]).kind).toBe('matched');
    expect(matchTradeToPlans({ ...observed, openedAt: '2026-10-14T09:15:00.000Z' }, [{ ...plan, status: 'expired' }]).kind).toBe('unplanned');
  });

  it.each(['cancelled', 'open', 'closed'] as const)('does not reuse a %s plan', (status) => {
    expect(matchTradeToPlans(observed, [{ ...plan, status }]).kind).toBe('unplanned');
  });

  it('returns ambiguous candidate IDs in deterministic order without guessed compliance', () => {
    const first = { ...plan, id: 'z', entry: 2000.3 };
    const second = { ...plan, id: 'a', lots: 1 };
    const expected = { kind: 'ambiguous', planId: null, candidatePlanIds: ['a', 'z'], flags: ['AMBIGUOUS_MATCH'] };
    expect(matchTradeToPlans(observed, [first, second])).toEqual(expected);
    expect(matchTradeToPlans(observed, [second, first])).toEqual(expected);
  });

  it('does not choose between conflicting duplicate plan identities', () => {
    expect(matchTradeToPlans(observed, [plan, { ...plan, lots: 0.3 }])).toMatchObject({
      kind: 'ambiguous', planId: null, candidatePlanIds: ['plan-1'],
    });
  });

  it('treats entry tolerance as absolute price, and includes exact decimal boundaries', () => {
    const decimalPlan = { ...plan, entry: 1.1, entryTolerance: 0.1 };
    expect(matchTradeToPlans({ ...observed, entry: 1.2 }, [decimalPlan]).kind).toBe('matched');
    expect(matchTradeToPlans({ ...observed, entry: 1 }, [decimalPlan]).kind).toBe('matched');
    expect(matchTradeToPlans({ ...observed, entry: 1.2000000000000002 }, [decimalPlan]).kind).toBe('unplanned');
    expect(matchTradeToPlans({ ...observed, entry: 2001 }, [{ ...plan, entryTolerance: 0.01 }]).kind).toBe('unplanned');
  });

  it('supports a zero tolerance without widening it by a floating epsilon', () => {
    expect(matchTradeToPlans({ ...observed, entry: 2000 }, [{ ...plan, entryTolerance: 0 }]).kind).toBe('matched');
    expect(matchTradeToPlans({ ...observed, entry: 2000.000000000001 }, [{ ...plan, entryTolerance: 0 }]).kind).toBe('unplanned');
  });

  it.each([
    { entry: NaN }, { entry: Infinity }, { entry: 0 }, { lots: -1 }, { lots: Infinity },
    { stopLoss: -1 }, { takeProfit: NaN }, { side: 'hold' }, { accountId: '' }, { symbol: '' },
    { canonicalSymbol: '' }, { openedAt: 'not a date' }, { openedAt: '2026-10-13T09:15:00' },
    { openedAt: '2026-02-30T09:15:00Z' }, { openedAt: '2026-10-13T24:00:00Z' },
  ])('returns unplanned without throwing on malformed broker data %j', (changes) => {
    expect(matchTradeToPlans({ ...observed, ...changes } as BrokerTradeObservation, [plan]).kind).toBe('unplanned');
  });

  it.each([
    { entryTolerance: -1 }, { lotDeviationPercent: NaN }, { validUntil: '2026-10-13T08:00:00Z' },
    { createdAt: 'invalid' }, { status: 'invalid' }, { lots: 0 }, { stopLoss: null },
  ])('skips invalid candidates %j', (changes) => {
    const bad = { ...plan, ...changes } as PlanMatchCandidate;
    expect(matchTradeToPlans(observed, [bad, { ...plan, id: 'valid' }]).planId).toBe('valid');
  });

  it('handles empty or corrupt collections safely', () => {
    expect(matchTradeToPlans(observed, []).kind).toBe('unplanned');
    expect(matchTradeToPlans(null as unknown as BrokerTradeObservation, [plan]).kind).toBe('unplanned');
    expect(matchTradeToPlans(observed, null as unknown as PlanMatchCandidate[]).kind).toBe('unplanned');
    expect(matchTradeToPlans(observed, [null as unknown as PlanMatchCandidate]).kind).toBe('unplanned');
  });

  it('does not mutate observations, candidates, or candidate order', () => {
    expect(matchTradeToPlans(Object.freeze(observed), Object.freeze([Object.freeze(plan)])).kind).toBe('matched');
  });
});

describe('evaluateTradeCompliance', () => {
  it('reports oversized lots, changed stops and targets, and manual-link entry slippage', () => {
    expect(evaluateTradeCompliance(plan, { ...observed, lots: 0.2, stopLoss: 1980, takeProfit: 2040, entry: 2001 })).toEqual([
      'LOT_DEVIATION', 'OVERSIZED_LOT', 'SL_MOVED', 'TP_CHANGED', 'ENTRY_SLIPPAGE',
    ]);
  });

  it('flags undersizing as a deviation without labeling it oversized', () => {
    expect(evaluateTradeCompliance(plan, { ...observed, lots: 0.09 })).toEqual(['LOT_DEVIATION']);
  });

  it('includes exact percent boundaries and flags the next decimal outside', () => {
    expect(evaluateTradeCompliance(plan, { ...observed, lots: 0.105 })).toEqual([]);
    expect(evaluateTradeCompliance(plan, { ...observed, lots: 0.095 })).toEqual([]);
    expect(evaluateTradeCompliance(plan, { ...observed, lots: 0.10500000000000001 })).toEqual(['LOT_DEVIATION', 'OVERSIZED_LOT']);
  });

  it.each([null, 0])('flags observed stop/target removal (%s)', (missing) => {
    expect(evaluateTradeCompliance(plan, { ...observed, stopLoss: missing, takeProfit: missing })).toEqual(['SL_REMOVED', 'TP_CHANGED']);
  });

  it('does not invent removal when broker history omitted stops', () => {
    expect(evaluateTradeCompliance(plan, { ...observed, stopLoss: undefined, takeProfit: undefined })).toEqual([]);
  });

  it('flags a stop tightened as well as one widened', () => {
    expect(evaluateTradeCompliance(plan, { ...observed, stopLoss: 1995 })).toEqual(['SL_MOVED']);
    const sell = { ...plan, side: 'sell' as const, stopLoss: 2010, takeProfit: 1980 };
    expect(evaluateTradeCompliance(sell, { ...observed, side: 'sell', stopLoss: 2005, takeProfit: 1980 })).toEqual(['SL_MOVED']);
  });

  it('ignores floating-point representation noise but not real tiny-price changes', () => {
    const decimalPlan = { ...plan, stopLoss: 0.3, takeProfit: 0.6 };
    expect(evaluateTradeCompliance(decimalPlan, { ...observed, stopLoss: 0.1 + 0.2, takeProfit: 0.2 + 0.4 })).toEqual([]);
    expect(evaluateTradeCompliance({ ...plan, stopLoss: 1e-8 }, { ...observed, stopLoss: 1.00000001e-8 })).toEqual(['SL_MOVED']);
  });

  it('supports scientific-notation tolerance and volume', () => {
    const tinyPlan = { ...plan, entry: 1e-8, entryTolerance: 1e-10, lots: 1e-8 };
    expect(evaluateTradeCompliance(tinyPlan, { ...observed, entry: 1.01e-8, lots: 1.05e-8 })).toEqual([]);
  });

  it('rejects corrupt explicit links rather than marking invalid evidence compliant', () => {
    expect(() => evaluateTradeCompliance(plan, { ...observed, entry: NaN })).toThrow('VALIDATION_ERROR');
    expect(() => evaluateTradeCompliance({ ...plan, lots: 0 }, observed)).toThrow('VALIDATION_ERROR');
  });
});
