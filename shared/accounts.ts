export type AccountType = 'real' | 'demo';
export type TransactionType = 'deposit' | 'withdrawal';
export const currencies = ['USD', 'EUR', 'GBP', 'JPY', 'KZT', 'RUB', 'USDT'] as const;
export type AccountCurrency = typeof currencies[number];

// Ledger amounts are integer hundredths of the account currency (including JPY/USDT).
export interface AccountInput {
  name: string;
  broker: string;
  currency: AccountCurrency;
  type: AccountType;
  startingBalanceMinor: number;
}
export interface Account extends AccountInput {
  isProp?: boolean;
  id: string;
  createdAt: string;
  updatedAt: string;
  source: AccountSource;
  brokerLogin: string | null;
  brokerServer: string | null;
  lastSyncedAt: string | null;
  syncStatus: SyncStatus;
  syncError: BrokerErrorCode | null;
  syncIntervalMinutes: number;
  brokerBalanceMinor: number | null;
  brokerEquityMinor: number | null;
  hasCredentials: boolean;
  syncWarnings: string[];
}
export interface CashTransactionInput {
  accountId: string;
  type: TransactionType;
  amountMinor: number;
  occurredAt: string;
  note: string;
}
export interface CashTransaction extends CashTransactionInput {
  id: string;
  createdAt: string;
  updatedAt: string;
  source: AccountSource;
  externalTicket: string | null;
}
export interface ClosedTradeContribution {
  id: string;
  status: 'open' | 'closed';
  pnlMinor: number;
  closedAt: string | null;
}
export interface BalanceBreakdown {
  depositsMinor: number;
  withdrawalsMinor: number;
  closedPnlMinor: number;
  currentBalanceMinor: number;
}
export interface AccountSummary extends Account, BalanceBreakdown {}
export interface EquityPoint {
  id: string;
  at: string;
  kind: 'opening' | 'deposit' | 'withdrawal' | 'trade';
  balanceMinor: number;
}
export interface AccountDetails {
  account: AccountSummary;
  transactions: CashTransaction[];
  equity: EquityPoint[];
  hasHistory: boolean;
  positions: Mt5Position[];
  needsReviewCount: number;
}
export interface AccountTotals extends BalanceBreakdown {
  type: AccountType;
  currency: AccountCurrency;
  count: number;
  startingBalanceMinor: number;
}
export interface AccountsSnapshot {
  accounts: AccountSummary[];
  totals: AccountTotals[];
}
import type { AccountSource, BrokerErrorCode, Mt5Position, SyncStatus } from './mt5.js';
