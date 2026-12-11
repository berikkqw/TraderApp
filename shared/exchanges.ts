/** Exchange executions are fills, not closed round-trip trades or realized P&L. */
export type ExchangeProvider = 'binance' | 'bybit';
export type ExchangeRegion = 'global' | 'kazakhstan';
export type ExchangeCategory = 'spot' | 'linear' | 'inverse';
export interface ExchangeCredentials {
  provider: ExchangeProvider;
  region: ExchangeRegion;
  apiKey: string;
  apiSecret: string;
}
export interface ExchangeConnectRequest extends ExchangeCredentials {
  /** Reconnect/rotate keys; the exchange account identity must remain identical. */
  id?: string;
  name: string;
  /** Binance Spot needs explicitly selected symbols. Bybit accepts [] for all symbols. */
  symbols: string[];
  categories: ExchangeCategory[];
  /** Rolling historical import window, 1–90 days. */
  historyDays: number;
}
export interface ExchangeTestRequest extends ExchangeCredentials { categories?: ExchangeCategory[]; }
export const exchangeErrorCodes = ['VALIDATION_ERROR', 'EXCHANGE_NOT_FOUND', 'EXCHANGE_AUTH', 'EXCHANGE_FUTURES_AUTH', 'EXCHANGE_READ_ONLY_REQUIRED', 'EXCHANGE_NETWORK', 'EXCHANGE_RATE_LIMIT', 'EXCHANGE_CLOCK', 'EXCHANGE_REGION', 'EXCHANGE_INVALID_DATA', 'EXCHANGE_BUSY', 'EXCHANGE_DUPLICATE', 'EXCHANGE_ACCOUNT_MISMATCH', 'ENCRYPTION_UNAVAILABLE', 'CREDENTIALS_UNAVAILABLE', 'EXCHANGE_SYNC_FAILED'] as const;
export type ExchangeErrorCode = typeof exchangeErrorCodes[number];
export type ExchangeResult<T> = { ok: true; data: T } | { ok: false; error: { code: ExchangeErrorCode } };
export type ExchangeWarning = 'HISTORY_WINDOW_LIMITED' | 'SYMBOLS_FILTERED' | 'HISTORY_TRUNCATED' | 'BINANCE_SPOT_ONLY' | 'BYBIT_UNIFIED_ONLY' | 'EXECUTIONS_NOT_PNL';
export interface ExchangeBalance {
  asset: string;
  walletBalance: string;
  /** Binance free balance; unknown for a Bybit unified cross-margin wallet. */
  available: string | null;
  locked: string | null;
  equity: string | null;
  usdValue: string | null;
  borrowed: string | null;
}
export interface ExchangeExecution {
  positionSide?: 'BOTH'|'LONG'|'SHORT';
  realizedPnl?: string;
  externalId: string;
  orderId: string;
  symbol: string;
  category: ExchangeCategory;
  side: 'buy' | 'sell';
  price: string;
  quantity: string;
  value: string | null;
  fee: string;
  feeAsset: string | null;
  occurredAt: string;
}
export interface ExchangePosition {
  stopCoverage?: 'full'|'partial'|'none'|'unknown';
  symbol: string;
  category: 'linear' | 'inverse';
  positionIndex: 0 | 1 | 2;
  side: 'buy' | 'sell';
  quantity: string;
  entryPrice: string;
  markPrice: string;
  unrealizedPnl: string;
  /** Null when the response/query does not identify a settlement asset. */
  pnlAsset: string | null;
  stopLoss: string | null;
  takeProfit: string | null;
}
export interface ExchangeSnapshot {
  /** Last failed attempt to add USD-M. Does not invalidate the saved Spot snapshot. */
  futuresError?: ExchangeErrorCode | null;
  futures?: { balances: ExchangeBalance[]; income: ExchangeIncome[]; truncated: boolean };
  balances: ExchangeBalance[];
  /** Bybit selected derivatives; null means not fetched or unsupported (not zero positions). */
  positions: ExchangePosition[] | null;
  /** USD valuation from Bybit only; Binance Spot assets are never summed across coins. */
  totalEquityUsd: string | null;
  totalWalletBalanceUsd: string | null;
  warnings: ExchangeWarning[];
  historyFrom: string | null;
  historyTo: string | null;
}
export interface ExchangeIncome { externalId: string; type: string; asset: string; amount: string; symbol: string; occurredAt: string; }
export interface ExchangeConnection extends ExchangeSnapshot {
  id: string;
  name: string;
  provider: ExchangeProvider;
  region: ExchangeRegion;
  symbols: string[];
  categories: ExchangeCategory[];
  historyDays: number;
  hasCredentials: boolean;
  syncStatus: 'connected' | 'disconnected' | 'syncing' | 'error';
  syncError: ExchangeErrorCode | null;
  lastSyncedAt: string | null;
  executionCount: number;
  createdAt: string;
}
export interface ExchangeDetails {
  connection: ExchangeConnection;
  executions: ExchangeExecution[];
  /** Newest executions page; all stored fills remain in SQLite. */
  totalExecutions: number;
  offset: number;
  limit: number;
}
export interface ExchangeTestResult { provider: ExchangeProvider; readOnly: true; balances: ExchangeBalance[]; totalEquityUsd: string | null; futuresVerified?: boolean; }
