import { describe, expect, it } from 'vitest';
import { estimateManualClosePnl, type ManualCloseEstimateInput } from './manualClose.js';

const input: ManualCloseEstimateInput = { entry: 1.1, exitPrice: 1.102, lots: 1, side: 'buy', pipSize: 0.0001, pipValue: 10 };
describe('estimateManualClosePnl', () => {
  it('estimates forex P&L in integer hundredths from frozen pip values', () => {
    expect(estimateManualClosePnl(input)).toBe(20000);
    expect(estimateManualClosePnl({ ...input, lots: 0.3 })).toBe(6000);
  });
  it('reverses the result for sells and permits losing and breakeven closes', () => {
    expect(estimateManualClosePnl({ ...input, side: 'sell' })).toBe(-20000);
    expect(estimateManualClosePnl({ ...input, exitPrice: 1.099 })).toBe(-10000);
    expect(estimateManualClosePnl({ ...input, exitPrice: input.entry })).toBe(0);
  });
  it('uses frozen account-currency pip value without another conversion', () => {
    expect(estimateManualClosePnl({ ...input, entry: 150, exitPrice: 150.2, pipSize: 0.01, pipValue: 6.5 })).toBe(13000);
    expect(estimateManualClosePnl({ ...input, entry: 2000, exitPrice: 2001, pipSize: 0.01, pipValue: 1, lots: 0.1 })).toBe(1000);
  });
  it('rounds half cents symmetrically without binary subtraction errors', () => {
    const half = { ...input, entry: 1, exitPrice: 1.005, pipSize: 1, pipValue: 1 };
    expect(estimateManualClosePnl(half)).toBe(1);
    expect(estimateManualClosePnl({ ...half, side: 'sell' })).toBe(-1);
    expect(estimateManualClosePnl({ ...half, exitPrice: 1.004999 })).toBe(0);
  });
  it('supports scientific decimal notation', () => {
    expect(estimateManualClosePnl({ ...input, entry: 1e-7, exitPrice: 2e-7, pipSize: 1e-8, pipValue: 1, lots: 0.1 })).toBe(100);
  });
  it('rejects unsupported ledger amounts instead of returning unsafe numbers', () => {
    expect(() => estimateManualClosePnl({ ...input, lots: 1e12 })).toThrow('BALANCE_OVERFLOW');
  });
  it.each(['entry', 'exitPrice', 'lots', 'pipSize', 'pipValue'] as const)('rejects invalid %s', field => {
    for (const value of [0, -1, NaN, Infinity, null, undefined]) {
      expect(() => estimateManualClosePnl({ ...input, [field]: value } as ManualCloseEstimateInput)).toThrow('VALIDATION_ERROR');
    }
  });
  it('rejects invalid directions and missing input', () => {
    expect(() => estimateManualClosePnl({ ...input, side: 'auto' } as unknown as ManualCloseEstimateInput)).toThrow('VALIDATION_ERROR');
    expect(() => estimateManualClosePnl(null as unknown as ManualCloseEstimateInput)).toThrow('VALIDATION_ERROR');
  });
});
