import { describe, expect, it } from 'vitest';
import { calculateManualResult } from './manualLedger';

const input = { method: 'contract' as const, contractSize: 100000, tickSize: 1, tickValue: 1,
  profitCurrency: 'USD', accountCurrency: 'USD', conversionRate: 1, commissionMinor: 700, feesMinor: 50, swapMinor: -125,
  grossOverrideMinor: null, entry: 1.1, price: 1.102, lots: 1, side: 'buy' as const };
describe('manual trade net results', () => {
  it('EURUSD includes total commission, fees and negative swap once', () => {
    expect(calculateManualResult(input)).toEqual({ grossMinor: 20000, netMinor: 19125 });
  });
  it('reverses sell direction and credits positive swap', () => {
    expect(calculateManualResult({ ...input, side: 'sell', swapMinor: 125 })).toEqual({ grossMinor: -20000, netMinor: -20625 });
  });
  it('USDJPY converts JPY profit using the supplied valuation rate', () => {
    expect(calculateManualResult({ ...input, entry: 150, price: 151, profitCurrency: 'JPY', conversionRate: 0.0066, commissionMinor: 0, feesMinor: 0, swapMinor: 0 })).toEqual({ grossMinor: 66000, netMinor: 66000 });
  });
  it.each([
    ['XAUUSD', 2000, 2010, 100, 0.1, 10000],
    ['US30', 40000, 40050, 1, 2, 10000],
    ['BTCUSDT', 60000, 61000, 1, 0.1, 10000],
  ])('%s uses supplied broker contract size', (_, entry, price, contractSize, lots, grossMinor) => {
    expect(calculateManualResult({ ...input, entry, price, contractSize, lots }).grossMinor).toBe(grossMinor);
  });
  it('tick-valued futures are independent of contract-size multiplication', () => {
    expect(calculateManualResult({ ...input, method: 'tick', tickSize: 0.25, tickValue: 12.5, entry: 5000, price: 5001, lots: 2 }).grossMinor).toBe(10000);
  });
  it('breakeven price still loses transaction costs', () => {
    expect(calculateManualResult({ ...input, price: input.entry })).toEqual({ grossMinor: 0, netMinor: -875 });
  });
  it('gross override is explicit and does not bypass fees', () => {
    expect(calculateManualResult({ ...input, grossOverrideMinor: 12345 })).toEqual({ grossMinor: 12345, netMinor: 11470 });
  });
  it('rounds half cents away from zero in both directions', () => {
    const half = { ...input, entry: 1, price: 1.005, contractSize: 1 };
    expect(calculateManualResult(half).grossMinor).toBe(1);
    expect(calculateManualResult({ ...half, side: 'sell' }).grossMinor).toBe(-1);
  });
  it.each([{ commissionMinor: -1 }, { feesMinor: -1 }, { swapMinor: 0.1 }, { lots: 0 }, { price: NaN },
    { tickSize: 0 }, { conversionRate: 0 }, { conversionRate: 2 }, { contractSize: Infinity }, { grossOverrideMinor: 1e13 },
    { lots: 1e12 }, { profitCurrency: '' }])('rejects invalid values %j', patch => {
    expect(() => calculateManualResult({ ...input, ...patch })).toThrow('VALIDATION_ERROR');
  });
});
