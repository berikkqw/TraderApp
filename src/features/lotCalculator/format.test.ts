import { describe, expect, it } from 'vitest';
import { calculateLotSize } from '../../domain/lotCalculator';
import { formatAmount, formatDecimal } from './format';

describe('calculator numeric display', () => {
  it('does not round an allowed lot to a value outside its broker lot grid', () => {
    const result = calculateLotSize({
      balance: '25000', accountCurrency: 'USD', risk: { mode: 'percent', value: '1' },
      instrument: { symbol: 'EURUSD', assetClass: 'forex', contractSize: 100000, pipSize: 0.0001, pipValue: 10, pipValueCurrency: 'USD', quoteCurrency: 'USD', minLot: 0.01, lotStep: 0.01000000004 },
      entry: '1.1', stopLoss: '1.095', takeProfit: '1.11',
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(formatDecimal(result.value.lotSize, 'en-US')).toBe('0.49000000196');
    expect(formatDecimal(0.01000000004, 'en-US')).toBe('0.01000000004');
  });

  it('keeps the smallest permitted pip size and sub-cent risks visibly nonzero', () => {
    expect(formatDecimal(1e-12, 'en-US')).toBe('1E-12');
    expect(formatAmount(0.000001, 'USD', 'en-US')).toBe('0.000001 USD');
    expect(formatAmount(0, 'USD', 'en-US')).toBe('0.00 USD');
  });
});
