import type { AccountCurrency, AccountDetails, AccountType } from './accounts.js';

export type AccountSource = 'manual' | 'mt5' | 'import';
export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error' | 'disconnected';
export const brokerErrorCodes = [
  'METAAPI_SETUP_REQUIRED', 'METAAPI_CONSENT_REQUIRED', 'METAAPI_PROVISIONING_PENDING', 'METAAPI_PROVISIONING_FAILED', 'METAAPI_AMBIGUOUS_ACCOUNT',
  'METAAPI_AUTH', 'METAAPI_NOT_READY', 'METAAPI_READ_ONLY_REQUIRED', 'METAAPI_RATE_LIMIT', 'METAAPI_NETWORK', 'METAAPI_INVALID_DATA',
  'MT5_WINDOWS_ONLY', 'MT5_PYTHON_MISSING', 'MT5_PACKAGE_MISSING', 'MT5_TERMINAL_MISSING',
  'MT5_AUTH_FAILED', 'MT5_NOT_CONNECTED', 'MT5_TIMEOUT', 'MT5_ACCOUNT_MISMATCH',
  'MT5_BRIDGE_ERROR', 'MT5_RESPONSE_TOO_LARGE', 'VALIDATION_ERROR', 'ENCRYPTION_UNAVAILABLE',
  'CREDENTIALS_UNAVAILABLE', 'ACCOUNT_NOT_FOUND', 'ACCOUNT_HAS_HISTORY', 'BROKER_BUSY',
  'UNSUPPORTED_CURRENCY', 'UNSUPPORTED_ACCOUNT_MODE', 'IMPORT_INVALID', 'IMPORT_EMPTY',
  'IMPORT_EXPIRED', 'IMPORT_TOO_LARGE', 'IMPORT_TICKET_CONFLICT', 'IMPORT_ACCOUNT_MISMATCH',
  'BROKER_ACCOUNT_LOCKED', 'SYNC_FAILED',
] as const;
export type BrokerErrorCode = typeof brokerErrorCodes[number];
export type BrokerResult<T> = { ok: true; value: T } | { ok: false; error: BrokerErrorCode };

/** Secrets travel only to main and then to the child over stdin, never arguments. */
export interface BrokerCredentials { login: string; server: string; password: string; terminalPath: string; provider?: 'local' | 'metaapi'; token?: string; cloudAccountId?: string; region?: string }
export interface Mt5AccountInfo {
  login: string; server: string; currency: string; trade_mode: number;
  balance: number; equity: number; trade_allowed?: boolean;
}
export interface Mt5Position {
  ticket: string; identifier: string; time: number; time_msc: number; type: number;
  volume: number; price_open: number; price_current: number; sl: number; tp: number;
  profit: number; swap: number; symbol: string;
}
export interface Mt5Deal {
  /** Available on current terminals; omitted on older exports. Zero means absent. */
  sl?: number;
  tp?: number;
  ticket: string; order: string; position_id: string; time: number; time_msc: number;
  type: number; entry: number; volume: number; price: number;
  commission: number; swap: number; profit: number; fee: number; symbol: string; comment: string;
}
export interface BridgeContract {
  connect: { request: BrokerCredentials; response: Mt5AccountInfo };
  account_info: { request: undefined; response: Mt5AccountInfo };
  positions: { request: undefined; response: Mt5Position[] };
  history_deals: { request: { from: string; to: string }; response: Mt5Deal[] };
  disconnect: { request: undefined; response: null };
  /** Read-only candles from the terminal that is already open and logged in. Times are UTC seconds. */
  rates: { request: { symbol: string; timeframe: 'M1' | 'M5' | 'M15' | 'H1' | 'H4' | 'D1'; from: number; to: number }; response: Mt5Rates };
}
export interface Mt5Candle { time: number; open: number; high: number; low: number; close: number; volume: number }
export interface Mt5Rates { symbol: string; offset: number; offsetSource: string; rows: Mt5Candle[] }
export interface BrokerConnectionInfo {
  login: string; server: string; currency: AccountCurrency; type: AccountType;
  balanceMinor: number; equityMinor: number; readOnly: boolean | null;
}
export interface BrokerConnectRequest extends BrokerCredentials { name: string; accountId?: string; broker?: string }
export interface CloudGatewayStatus { configured: boolean; region: string | null }
export interface CloudGatewayConfiguration { token: string; region: string }
/** Explicit consent covers sending the investor password and possible MetaApi cloud charges. */
export interface CloudBrokerLoginRequest {
  name: string; broker: string; login: string; server: string; password: string;
  consent: boolean; accountId?: string;
}
export interface ImportedTrade {
  externalTicket: string; externalPositionId: string | null; ticketKind: 'deal' | 'position' | 'order';
  symbol: string; side: 'buy' | 'sell'; volume: number; entryPrice: number; exitPrice: number;
  openedAt: string; closedAt: string; pnlMinor: number; reviewReason: string | null;
}
export interface MappingResult { trades: ImportedTrade[]; warnings: string[]; sourceAccount?: string; sourceCurrency?: string }
export interface SyncReport { details: AccountDetails; added: number; duplicates: number; warnings: string[] }
export interface ImportPreview {
  token: string; fileName: string; trades: ImportedTrade[]; total: number;
  duplicates: number; warnings: string[]; currency: AccountCurrency;
}
