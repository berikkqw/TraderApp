import type { Instrument } from './instruments.js';

export type DecimalInput = string | number;
export type LotInstrumentSpec = Pick<Instrument, 'symbol' | 'assetClass' | 'contractSize' | 'pipSize' | 'pipValue' | 'quoteCurrency' | 'pipValueCurrency' | 'minLot' | 'lotStep'>;
export interface LotCalculatorInput {
  balance: DecimalInput;
  accountCurrency: string;
  risk: { mode: 'percent' | 'amount'; value: DecimalInput };
  instrument: LotInstrumentSpec;
  entry: DecimalInput;
  stopLoss: DecimalInput;
  takeProfit: DecimalInput;
  /** Auto by default. An explicit side validates the stop for future Trade Entry. */
  direction?: 'auto' | 'buy' | 'sell';
  /** One unit of pipValueCurrency buys this many accountCurrency units. */
  conversionRate?: DecimalInput;
}
export const lotErrorCodes = [
  'INVALID_BALANCE', 'INVALID_RISK', 'RISK_EXCEEDS_BALANCE', 'INVALID_CURRENCY',
  'INVALID_ENTRY', 'INVALID_STOP_LOSS', 'INVALID_TAKE_PROFIT', 'ZERO_SL_DISTANCE',
  'SL_WRONG_SIDE', 'TP_WRONG_SIDE', 'INCOMPLETE_SPECS', 'INVALID_SPECS',
  'CONVERSION_REQUIRED', 'INVALID_CONVERSION', 'INVALID_DIRECTION', 'NUMERIC_RANGE',
] as const;
export type LotErrorCode = typeof lotErrorCodes[number];
export interface LotCalculatorError { code: LotErrorCode; field: 'balance' | 'risk' | 'currency' | 'entry' | 'stopLoss' | 'takeProfit' | 'instrument' | 'conversionRate' | 'direction' }
export interface LotCalculation {
  direction: 'buy' | 'sell';
  balance: number;
  riskBudget: number;
  riskPercent: number;
  slDistance: number;
  tpDistance: number;
  pipValueInAccountCurrency: number;
  conversionRate: number;
  riskPerLot: number;
  rawLots: number;
  lotSize: number;
  units: number;
  moneyAtRisk: number;
  potentialProfit: number;
  riskRewardRatio: number;
  unusedRisk: number;
  minimumLotRisk: number;
  canTrade: boolean;
  warnings: Array<'BELOW_MIN_LOT'>;
}
export type LotCalculatorResult = { ok: true; value: LotCalculation } | { ok: false; errors: LotCalculatorError[] };
