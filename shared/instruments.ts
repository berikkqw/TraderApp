import type { AccountCurrency } from './accounts.js';

export type AssetClass = 'forex' | 'metal' | 'index' | 'crypto';
export interface Instrument {
  id: string;
  symbol: string;
  displayName: string;
  assetClass: AssetClass;
  contractSize: number | null;
  pipSize: number | null;
  /** Money for one pip/point at one lot, in pipValueCurrency. */
  pipValue: number | null;
  quoteCurrency: AccountCurrency;
  pipValueCurrency: AccountCurrency;
  minLot: number | null;
  lotStep: number | null;
  broker: string;
  brokerSymbol: string | null;
  specificationStatus: 'verified' | 'reference' | 'unavailable';
  sourceUrl: string | null;
  specificationNote: string;
  createdAt: string;
  updatedAt: string;
}
export interface InstrumentSpecUpdate {
  id: string;
  expectedUpdatedAt: string;
  contractSize: number;
  pipSize: number;
  pipValue: number;
  pipValueCurrency: AccountCurrency;
  minLot: number;
  lotStep: number;
}
export type InstrumentError = 'VALIDATION_ERROR' | 'INSTRUMENT_NOT_FOUND' | 'INSTRUMENT_CONFLICT' | 'INSTRUMENT_SAVE_FAILED';
export type InstrumentResult<T> = { ok: true; value: T } | { ok: false; error: InstrumentError };
