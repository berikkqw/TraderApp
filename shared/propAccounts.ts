import type { AccountInput, AccountDetails } from './accounts.js';
import type { ArchivedSignal } from './signalArchive.js';

export interface PropRules {
  company: string;
  phase: string;
  initialCapitalMinor: number;
  payoutDays: number;
  traderSharePercent: number;
  dailyLossPercent: number;
  maxLossPercent: number;
  drawdownMode: 'static' | 'trailing';
  dailyBasis: 'initial' | 'dayStart';
  profitTargetPercent: number;
  maxRiskPercent: number;
  minTradingDays: number;
  utcOffsetMinutes: number;
  resetHour: number;
  notes: string;
}
export interface PropTrade { openedAt: string; closedAt: string | null; pnlMinor: number; floatingMinor: number | null; status: string }
export interface PropCash { at: string; amountMinor: number }
export interface PropMetrics {
  balanceMinor: number; equityMinor: number; cycleProfitMinor: number;
  dailyPnlMinor: number; dailyRemainingMinor: number; overallRemainingMinor: number;
  tradingDays: number; targetMinor: number; dueAt: string; payoutEligible: boolean;
  distributableMinor: number; traderMinor: number; companyMinor: number;
  warnings: string[];
}
export interface PropCycle {
  id: string; startedAt: string; endedAt: string | null; openingBalanceMinor: number;
  payoutMinor: number; traderMinor: number; companyMinor: number; rules: PropRules;
}
export interface PropState { accountId: string; rules: PropRules; cycle: PropCycle; history: PropCycle[]; metrics: PropMetrics }
export type PropResult<T> = { ok: true; value: T } | { ok: false; error: string };
export interface PropCreate { account: AccountInput; rules: PropRules; startedAt?: string }
export interface PropPayout { accountId: string; cycleId: string; expectedBalanceMinor: number; expectedPayoutMinor: number; expectedTraderMinor: number }
export interface SignalChoice extends ArchivedSignal { linkedTrades: number; netMinor: number }
export type PropCreated = { details: AccountDetails; prop: PropState };
