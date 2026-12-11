import type { TradeRecord } from './tradePlans.js';

/** All costs and results are hundredths of the account currency. */
export interface ManualValuation {
  method: 'contract' | 'tick';
  contractSize: number;
  tickSize: number;
  tickValue: number;
  profitCurrency: string;
  conversionRate: number;
  commissionMinor: number;
  feesMinor: number;
  /** Signed: negative is a charge, positive is a credit. */
  swapMinor: number;
  grossOverrideMinor: number | null;
}
export interface ManualLedgerInput extends ManualValuation {
  signalId?: string | null;
  id: string;
  expectedUpdatedAt: string | null;
  accountId: string;
  instrumentId: string;
  side: 'buy' | 'sell';
  status: 'open' | 'closed';
  entry: number;
  price: number;
  lots: number;
  openedAt: string;
  valuedAt: string;
  notes: string;
  strategyId?: string | null;
  stopLoss?: number | null;
  /** Optional take-profit level recorded with the trade. */
  takeProfit?: number | null;
  pipSize?: number;
}
export interface ManualLedgerRow {
  signal?: import('./signalArchive.js').ArchivedSignal | null;
  trade: TradeRecord;
  input: ManualLedgerInput;
  grossMinor: number;
  netMinor: number;
}
export interface ManualLedgerSnapshot {
  rows: ManualLedgerRow[];
  grossMinor: number;
  commissionMinor: number;
  feesMinor: number;
  swapMinor: number;
  netMinor: number;
  floatingMinor: number;
  equityMinor: number;
  unvaluedOpenCount: number;
}
