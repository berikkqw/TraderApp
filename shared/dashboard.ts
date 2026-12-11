import type { AccountCurrency } from './accounts.js';
import type { ArchivePerformance } from './archive.js';
import type { TradeStatus } from './tradePlans.js';

export type DashboardRange = 'today' | '7d' | '30d' | 'all';
export interface DashboardQuery { accountId: string | null; range: DashboardRange }
/** Minimal read-only projection. Money remains integer account-currency hundredths. */
export interface DashboardTrade {
  id: string; accountId: string; accountName: string; currency: AccountCurrency;
  symbol: string; side: 'buy' | 'sell'; status: TradeStatus;
  openedAt: string; closedAt: string | null; pnlMinor: number; initialRiskMinor: number | null;
  strategyId: string | null; strategyName: string | null; isPlanned: boolean;
  complianceFlags: string[]; requiredRulesMissed: number; mistakeIds: string[]; needsReview: boolean;
}
export interface DashboardPoint { label: string; value: number }
export interface DashboardStrategy {
  id: string | null; name: string | null; tradeCount: number; winRate: number | null; avgR: number | null; pnlMinor: number;
}
export interface DashboardCurrency {
  currency: AccountCurrency; performance: ArchivePerformance;
  totalPnlMinor: number; previousPnlMinor: number | null; deltaMinor: number | null; deltaPercent: number | null;
  curve: DashboardPoint[]; days?: DashboardPoint[]; weekdays: DashboardPoint[]; months: DashboardPoint[];
  strategies: DashboardStrategy[];
  mistakes: { id: string; lossMinor: number; tradeCount: number }[];
  trends: { trades: number[]; winRate: number[]; profitFactor: number[]; avgR: number[] };
}
export interface DashboardAggregation {
  from: string | null; to: string; previousFrom: string | null; previousTo: string | null;
  tradeCount: number; wins: number; losses: number; breakeven: number; winRate: number | null;
  executedCount: number; plannedCount: number; unplannedCount: number; complianceRate: number | null; ruleBreakCount: number;
  currencies: DashboardCurrency[]; recent: DashboardTrade[];
}
export interface DashboardTodayPlan {
  accountId: string; accountName: string; currency: AccountCurrency; date: string;
  maxTrades: number | null; maxLossMinor: number | null; tradesToday: number; realizedPnlMinor: number; notes: string;
}
export interface DashboardSnapshot extends DashboardAggregation {
  accountCount: number; generatedAt: string; utcOffsetMinutes: number;
  mistakes: { id: string; name: string }[]; today: DashboardTodayPlan[];
}
export type DashboardResult<T> = { ok: true; value: T } | { ok: false; error: 'VALIDATION_ERROR' | 'ACCOUNT_NOT_FOUND' | 'STATS_OVERFLOW' | 'DASHBOARD_FAILED' };
