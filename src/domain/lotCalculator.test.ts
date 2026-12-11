import { describe, expect, it } from 'vitest';
import type { LotCalculation, LotCalculatorInput, LotErrorCode, LotInstrumentSpec } from '../../shared/lotCalculator';
import { calculateLotSize } from './lotCalculator';

const eurusd: LotInstrumentSpec = {
  symbol: 'EURUSD', assetClass: 'forex', contractSize: 100_000,
  pipSize: 0.0001, pipValue: 10, quoteCurrency: 'USD', pipValueCurrency: 'USD', minLot: 0.01, lotStep: 0.01,
};
const input: LotCalculatorInput = {
  balance: '10000', accountCurrency: 'USD', risk: { mode: 'percent', value: '1' },
  instrument: eurusd, entry: '1.10000', stopLoss: '1.09500', takeProfit: '1.11000',
};

function calculated(overrides: Partial<LotCalculatorInput> = {}): LotCalculation {
  const result = calculateLotSize({ ...input, ...overrides });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.errors.map(error => error.code).join(', '));
  return result.value;
}
function rejects(overrides: Partial<LotCalculatorInput>, code: LotErrorCode) {
  const result = calculateLotSize({ ...input, ...overrides });
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('Expected invalid input');
  expect(result.errors.map(error => error.code)).toContain(code);
}

describe('exact lot sizing across asset classes', () => {
  it('EURUSD: 1% of $10,000 with a 50-pip stop produces 0.20 lots and $100 risk', () => {
    expect(calculated()).toEqual({
      direction: 'buy', balance: 10000, riskBudget: 100, riskPercent: 1,
      slDistance: 50, tpDistance: 100, pipValueInAccountCurrency: 10, conversionRate: 1,
      riskPerLot: 500, rawLots: 0.2, lotSize: 0.2, units: 20000,
      moneyAtRisk: 100, potentialProfit: 200, riskRewardRatio: 2, unusedRisk: 0,
      minimumLotRisk: 5, canTrade: true, warnings: [],
    });
  });

  it('USDJPY: converts 1,000 JPY per pip at 0.00625 USD per JPY', () => {
    const value = calculated({
      instrument: { ...eurusd, symbol: 'USDJPY', pipSize: 0.01, pipValue: 1000, quoteCurrency: 'JPY', pipValueCurrency: 'JPY' },
      entry: '160', stopLoss: '159.50', takeProfit: '161', conversionRate: '0.00625',
    });
    expect(value).toMatchObject({ direction: 'buy', slDistance: 50, tpDistance: 100, pipValueInAccountCurrency: 6.25, riskPerLot: 312.5, lotSize: 0.32, units: 32000, moneyAtRisk: 100, potentialProfit: 200 });
  });

  it('XAUUSD: uses the supplied 100-ounce lot and $1 per 0.01 pip', () => {
    const value = calculated({ instrument: { ...eurusd, symbol: 'XAUUSD', assetClass: 'metal', contractSize: 100, pipSize: 0.01, pipValue: 1 }, entry: 2000, stopLoss: 1995, takeProfit: 2010 });
    expect(value).toMatchObject({ slDistance: 500, tpDistance: 1000, riskPerLot: 500, lotSize: 0.2, units: 20, moneyAtRisk: 100, potentialProfit: 200 });
  });

  it('US30: supports index points with a 0.1 lot step', () => {
    const value = calculated({ instrument: { ...eurusd, symbol: 'US30', assetClass: 'index', contractSize: 1, pipSize: 1, pipValue: 1, minLot: 0.1, lotStep: 0.1 }, entry: 40000, stopLoss: 39950, takeProfit: 40150 });
    expect(value).toMatchObject({ slDistance: 50, tpDistance: 150, lotSize: 2, units: 2, riskPerLot: 50, moneyAtRisk: 100, potentialProfit: 300, riskRewardRatio: 3 });
  });

  it('BTCUSDT: floors to the 0.001 step and leaves unused risk', () => {
    const value = calculated({ accountCurrency: 'USDT', instrument: { ...eurusd, symbol: 'BTCUSDT', assetClass: 'crypto', contractSize: 1, pipSize: 0.01, pipValue: 0.01, minLot: 0.001, lotStep: 0.001, quoteCurrency: 'USDT', pipValueCurrency: 'USDT' }, entry: 60000, stopLoss: 59400, takeProfit: 61200 });
    expect(value).toMatchObject({ slDistance: 60000, riskPerLot: 600, lotSize: 0.166, units: 0.166, moneyAtRisk: 99.6, potentialProfit: 199.2, unusedRisk: 0.4, minimumLotRisk: 0.6 });
  });

  it('accepts a fixed cash risk and derives its percent of balance', () => {
    expect(calculated({ risk: { mode: 'amount', value: '75' } })).toMatchObject({ riskBudget: 75, riskPercent: 0.75, lotSize: 0.15, moneyAtRisk: 75, potentialProfit: 150 });
  });

  it('accepts conventional fractional input without a leading zero', () => {
    expect(calculated({ risk: { mode: 'percent', value: '.5' } })).toMatchObject({ riskBudget: 50, riskPercent: 0.5, lotSize: 0.1, moneyAtRisk: 50 });
  });

  it('infers sell direction from a stop above entry', () => {
    expect(calculated({ entry: '1.10000', stopLoss: '1.10500', takeProfit: '1.09000' })).toMatchObject({ direction: 'sell', slDistance: 50, tpDistance: 100, lotSize: 0.2, riskRewardRatio: 2 });
  });

  it('uses the explicit pip value as authoritative and contract size only for units', () => {
    const value = calculated({ instrument: { ...eurusd, contractSize: 10, pipValue: 5 } });
    expect(value).toMatchObject({ riskPerLot: 250, lotSize: 0.4, units: 4, moneyAtRisk: 100 });
  });

  it('multiplies by account units per pip-value currency unit, using the supplied rate direction', () => {
    const value = calculated({ accountCurrency: 'KZT', balance: '4600000', conversionRate: '460' });
    expect(value).toMatchObject({ conversionRate: 460, riskBudget: 46000, pipValueInAccountCurrency: 4600, riskPerLot: 230000, lotSize: 0.2, moneyAtRisk: 46000 });
  });

  it('requires conversion based on pip-value currency rather than quote currency', () => {
    const value = calculated({ instrument: { ...eurusd, quoteCurrency: 'JPY', pipValueCurrency: 'USD' }, conversionRate: '999' });
    expect(value).toMatchObject({ conversionRate: 1, pipValueInAccountCurrency: 10, lotSize: 0.2 });
  });
});

describe('rounding and affordable volume', () => {
  it('keeps exact 0.29 at a step boundary that binary floor arithmetic can undersize', () => {
    const value = calculated({ risk: { mode: 'amount', value: 29 }, entry: 1.1, stopLoss: 1.099, takeProfit: 1.102 });
    expect(value).toMatchObject({ slDistance: 10, riskPerLot: 100, rawLots: 0.29, lotSize: 0.29, moneyAtRisk: 29 });
  });

  it('floors values just below a step without an epsilon that could exceed risk', () => {
    const value = calculated({ risk: { mode: 'amount', value: '28.999999999999999999' }, entry: '1.1', stopLoss: '1.099', takeProfit: '1.102' });
    expect(value.lotSize).toBe(0.28);
    expect(value.moneyAtRisk).toBe(28);
  });

  it('rejects a fine-step volume whose numeric conversion would round above the exact risk budget', () => {
    // The exact lot is 999999999.99999999, but JS converts it to 1000000000.
    rejects({
      balance: '2000000000', risk: { mode: 'amount', value: '999999999.99999999' },
      instrument: { ...eurusd, contractSize: 1, pipSize: 1, pipValue: 1, minLot: 0.00000001, lotStep: 0.00000001 },
      entry: '10', stopLoss: '9', takeProfit: '12',
    }, 'NUMERIC_RANGE');
  });

  it('rejects numeric volume conversion that loses a step even when it rounds down', () => {
    rejects({
      balance: '2000000000', risk: { mode: 'amount', value: '1234567890.12345678' },
      instrument: { ...eurusd, contractSize: 1, pipSize: 1, pipValue: 1, minLot: 0.00000001, lotStep: 0.00000001 },
      entry: '10', stopLoss: '9', takeProfit: '12',
    }, 'NUMERIC_RANGE');
  });

  it('does not round a just-below-minimum budget up to the minimum', () => {
    const value = calculated({ risk: { mode: 'amount', value: '4.99999999999999999' } });
    expect(value).toMatchObject({ lotSize: 0, units: 0, moneyAtRisk: 0, potentialProfit: 0, minimumLotRisk: 5, canTrade: false, warnings: ['BELOW_MIN_LOT'] });
  });

  it('accepts an exactly affordable minimum lot', () => {
    expect(calculated({ risk: { mode: 'amount', value: '5' } })).toMatchObject({ lotSize: 0.01, moneyAtRisk: 5, canTrade: true, warnings: [] });
  });

  it('uses the first whole step at or above minLot for the minimum-lot risk', () => {
    const instrument = { ...eurusd, minLot: 0.015, lotStep: 0.01 };
    expect(calculated({ instrument, risk: { mode: 'amount', value: '9.99' } })).toMatchObject({ lotSize: 0, minimumLotRisk: 10, canTrade: false });
    expect(calculated({ instrument, risk: { mode: 'amount', value: '10' } })).toMatchObject({ lotSize: 0.02, minimumLotRisk: 10, canTrade: true });
  });

  it('permits steps larger than minLot without inventing an unavailable smaller trade', () => {
    expect(calculated({ instrument: { ...eurusd, minLot: 0.01, lotStep: 0.1 }, risk: { mode: 'amount', value: '49.99' } })).toMatchObject({ lotSize: 0, minimumLotRisk: 50, canTrade: false });
  });

  it('does not mutate reusable caller inputs', () => {
    const source = structuredClone(input);
    const before = structuredClone(source);
    calculateLotSize(source);
    expect(source).toEqual(before);
  });
});

describe('invalid input', () => {
  it.each([0, -1, NaN, Infinity, '', 'abc', '1/2', '1e999'])('rejects balance %s', balance => rejects({ balance }, 'INVALID_BALANCE'));
  it.each([0, -1, NaN, Infinity, '', 'abc'])('rejects risk %s', value => rejects({ risk: { mode: 'amount', value } }, 'INVALID_RISK'));
  it('rejects a percent above 100 and a cash amount above balance', () => {
    rejects({ risk: { mode: 'percent', value: '100.0001' } }, 'INVALID_RISK');
    rejects({ risk: { mode: 'amount', value: '10000.01' } }, 'RISK_EXCEEDS_BALANCE');
    expect(calculated({ risk: { mode: 'percent', value: '100' } }).riskBudget).toBe(10000);
  });
  it.each(['entry', 'stopLoss', 'takeProfit'] as const)('rejects invalid %s', field => {
    const code = { entry: 'INVALID_ENTRY', stopLoss: 'INVALID_STOP_LOSS', takeProfit: 'INVALID_TAKE_PROFIT' } as const;
    rejects({ [field]: 0 }, code[field]);
    rejects({ [field]: Infinity }, code[field]);
  });
  it('rejects zero stop distance before division', () => rejects({ stopLoss: input.entry }, 'ZERO_SL_DISTANCE'));
  it('validates a forced direction against the stop', () => {
    rejects({ direction: 'buy', stopLoss: '1.105', takeProfit: '1.11' }, 'SL_WRONG_SIDE');
    rejects({ direction: 'sell', stopLoss: '1.095', takeProfit: '1.09' }, 'SL_WRONG_SIDE');
    rejects({ direction: 'hold' as 'buy' }, 'INVALID_DIRECTION');
  });
  it('rejects take profit at entry or on the losing side', () => {
    rejects({ takeProfit: '1.1' }, 'TP_WRONG_SIDE');
    rejects({ takeProfit: '1.09' }, 'TP_WRONG_SIDE');
    rejects({ stopLoss: '1.105', takeProfit: '1.11' }, 'TP_WRONG_SIDE');
  });
  it.each(['contractSize', 'pipSize', 'pipValue', 'minLot', 'lotStep'] as const)('rejects missing or invalid %s specifications', field => {
    rejects({ instrument: { ...eurusd, [field]: null } }, 'INCOMPLETE_SPECS');
    rejects({ instrument: { ...eurusd, [field]: 0 } }, 'INVALID_SPECS');
    rejects({ instrument: { ...eurusd, [field]: NaN } }, 'INVALID_SPECS');
  });
  it('rejects missing instruments and invalid currency', () => {
    rejects({ instrument: undefined as unknown as LotInstrumentSpec }, 'INCOMPLETE_SPECS');
    rejects({ accountCurrency: 'UNKNOWN' }, 'INVALID_CURRENCY');
  });
  it('requires an explicit conversion for a different currency', () => {
    rejects({ accountCurrency: 'EUR' }, 'CONVERSION_REQUIRED');
    rejects({ accountCurrency: 'EUR', conversionRate: 0 }, 'INVALID_CONVERSION');
    rejects({ accountCurrency: 'EUR', conversionRate: -1 }, 'INVALID_CONVERSION');
    rejects({ accountCurrency: 'EUR', conversionRate: Infinity }, 'INVALID_CONVERSION');
    expect(calculated({ accountCurrency: 'EUR', conversionRate: '0.8' })).toMatchObject({ riskPerLot: 400, lotSize: 0.25, moneyAtRisk: 100 });
  });
  it('returns a range error instead of infinite or unsafe display values', () => {
    rejects({ balance: '1e40', risk: { mode: 'percent', value: 1 } }, 'NUMERIC_RANGE');
  });
});
