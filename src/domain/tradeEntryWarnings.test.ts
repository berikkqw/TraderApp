import { describe, expect, it } from 'vitest';
import { signedPips, tradeEntryWarnings } from './tradeEntryWarnings';
const base = { strategyId: 'strategy', stopLoss: 1.09, entry: 1.1, side: 'buy' as const, riskMinor: 1000, balanceMinor: 100000, maxRiskPercent: 1 };
describe('trade entry reminders', () => {
  it('accepts risk exactly at the limit', () => expect(tradeEntryWarnings(base)).toEqual([]));
  it('warns before recording a trade without strategy or stop', () => expect(tradeEntryWarnings({ ...base, strategyId: null, stopLoss: null })).toEqual(['NO_STRATEGY', 'NO_STOP']));
  it.each([1.1, 1.2, 0, NaN])('rejects an invalid buy stop %s', stopLoss => expect(tradeEntryWarnings({ ...base, stopLoss })).toContain('WRONG_STOP'));
  it('detects wrong sell stops', () => expect(tradeEntryWarnings({ ...base, side: 'sell' })).toContain('WRONG_STOP'));
  it('warns about excess risk', () => expect(tradeEntryWarnings({ ...base, riskMinor: 1001 })).toEqual(['RISK_LIMIT']));
  it('does not divide by an empty balance', () => expect(tradeEntryWarnings({ ...base, balanceMinor: 0 })).toEqual(['NO_BALANCE']));
  it('calculates signed forex and crypto distance', () => {
    expect(signedPips(1.1, 1.102, 0.0001, 'buy')).toBeCloseTo(20);
    expect(signedPips(150, 149, 0.01, 'sell')).toBe(100);
    expect(signedPips(60000, 60100, 0.01, 'sell')).toBe(-10000);
    expect(signedPips(1, 2, 0, 'buy')).toBeNull();
  });
});
