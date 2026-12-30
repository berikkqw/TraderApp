import { describe, expect, it } from 'vitest';
import { lotSize } from './simpleLot';

const base = { balance: 10_000, risk: 1, contract: 100_000, quoteIsUsd: true, commission: 0 };
describe('simple lot size', () => {
  it('sizes a USD-quoted pair', () => {
    expect(lotSize({ ...base, entry: 1.1, stop: 1.095 })?.lots).toBe(0.2);
  });
  it('converts USD-base pairs at the entry price', () => {
    expect(lotSize({ ...base, entry: 150, stop: 149.5, quoteIsUsd: false })?.lots).toBe(0.3);
  });
  it('includes commission and never rounds up', () => {
    const result = lotSize({ ...base, entry: 1.1, stop: 1.095, commission: 7 })!;
    expect(result.lots).toBe(0.19);
    expect(result.actualRisk).toBeLessThanOrEqual(result.riskMoney);
  });
  it('sizes gold with a 100 oz contract', () => {
    expect(lotSize({ ...base, contract: 100, entry: 2400, stop: 2390 })?.lots).toBe(0.1);
  });
  it('rejects invalid input', () => {
    expect(lotSize({ ...base, entry: 1.1, stop: 1.1 })).toBeNull();
    expect(lotSize({ ...base, risk: 0, entry: 1.1, stop: 1 })).toBeNull();
    expect(lotSize({ ...base, entry: Number.NaN, stop: 1 })).toBeNull();
  });
});
