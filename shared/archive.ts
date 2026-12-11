import type { AccountCurrency } from './accounts.js';
import type { TradeSession } from './strategies.js';
import type { TradeRecord, TradeRevision } from './tradePlans.js';

export interface SessionWindow { enabled: boolean; startMinute: number; endMinute: number }
export interface SessionSettings {
  /** Fixed UTC offset; explicit and independent of the computer's timezone/DST. */
  utcOffsetMinutes: number;
  asia: SessionWindow; london: SessionWindow; newYork: SessionWindow;
}
/** Editable illustrative windows, not exchange/broker trading calendars. */
export const defaultSessionSettings: SessionSettings = {
  // Astana local time (UTC+05:00). Windows are editable in Settings.
  utcOffsetMinutes: 300,
  asia: { enabled: true, startMinute: 300, endMinute: 840 },
  london: { enabled: true, startMinute: 780, endMinute: 1320 },
  newYork: { enabled: true, startMinute: 1080, endMinute: 180 },
};
export interface MistakeDefinition { id: string; code: string; nameRu: string; nameKk: string; isDefault: boolean; retiredAt: string | null; usageCount: number; updatedAt: string }
export interface MistakeInput { nameRu: string; nameKk: string }
export interface MistakeUpdate extends MistakeInput, TradeRevision {}
export interface ArchiveFilters {
  accountId: string | null;
  /** null = all, '__none__' = unassigned. */
  strategyId: string | null;
  symbol: string | null;
  session: TradeSession | null;
  result: 'win' | 'loss' | 'breakeven' | null;
  mistakeId: string | null;
  /** Inclusive close dates in the configured session UTC offset. */
  dateFrom: string | null; dateTo: string | null;
}
export const emptyArchiveFilters: ArchiveFilters = { accountId:null,strategyId:null,symbol:null,session:null,result:null,mistakeId:null,dateFrom:null,dateTo:null };
export type ArchiveSort = 'date' | 'account' | 'symbol' | 'side' | 'strategy' | 'pnl' | 'rMultiple' | 'lots' | 'session';
export interface ArchiveQuery { filters: ArchiveFilters; sortBy: ArchiveSort; sortDirection: 'asc' | 'desc'; page: number; pageSize: number; trendPeriod: 'week' | 'month'; calendarMonth?: string }
export interface ArchiveCalendar {
  month: string;
  days: { date: string; total: number; trades: Pick<ArchiveTrade,'id'|'symbol'|'pnlMinor'|'currency'|'accountName'>[] }[];
}
export interface ArchiveTrade extends TradeRecord {
  signal?: import('./signalArchive.js').ArchivedSignal | null;
  status: 'closed'; closedAt: string; accountName: string; strategyName: string | null;
  initialRiskMinor: number | null; rMultiple: number | null;
  session: TradeSession; sessionSource: 'auto' | 'recorded';
  executionEditable: boolean;
}
export interface AnalyticsTrade {
  id: string; accountId: string; currency: AccountCurrency; pnlMinor: number; initialRiskMinor: number | null;
  closedAt: string; mistakeIds: readonly string[];
}
export interface WinRateGroup { tradeCount: number; wins: number; losses: number; breakeven: number; winRate: number | null }
export interface CurrencyPerformance {
  currency: AccountCurrency; tradeCount: number; totalPnlMinor: number; grossProfitMinor: number; grossLossMinor: number;
  profitFactor: number | null; profitFactorState: 'finite' | 'noLosses' | 'noMovement';
  /** Peak-to-trough drop in cumulative closed-trade P&L starting at zero; excludes cash flows. */
  maxDrawdownMinor: number;
}
export interface ArchivePerformance extends WinRateGroup { avgR: number | null; rSampleCount: number; currencies: CurrencyPerformance[] }
export interface MistakeFrequency {
  mistakeId: string; tradeCount: number; losingTradeCount: number;
  losses: { currency: AccountCurrency; lossMinor: number }[];
}
export interface MistakeTrendPoint {
  period: string; tradeCount: number; taggedTradeCount: number; tagCount: number;
  losses: { currency: AccountCurrency; lossMinor: number }[];
}
export interface MistakeAnalytics {
  frequencies: MistakeFrequency[]; trend: MistakeTrendPoint[];
  withMistakes: WinRateGroup; withoutMistakes: WinRateGroup;
}
export interface ArchiveOptions {
  accounts: { id: string; name: string; currency: AccountCurrency }[];
  strategies: { id: string; name: string }[]; symbols: string[]; mistakes: MistakeDefinition[];
}
export interface ArchiveSnapshot {
  calendar?: ArchiveCalendar;
  trades: ArchiveTrade[]; total: number; page: number; pageSize: number;
  performance: ArchivePerformance; mistakes: MistakeAnalytics; options: ArchiveOptions; sessions: SessionSettings;
}
export interface ArchiveExecutionUpdate extends TradeRevision {
  entry: number; stopLoss: number | null; takeProfit: number | null; exitPrice: number; lots: number;
  pnlMinor: number; openedAt: string; closedAt: string; initialRiskMinor: number | null;
}
export interface TradeMistakeUpdate extends TradeRevision { mistakeIds: string[] }
export type ArchiveError = 'PROP_HISTORY_LOCKED' | 'VALIDATION_ERROR' | 'TRADE_NOT_FOUND' | 'TRADE_CONFLICT' | 'BROKER_READ_ONLY' | 'INVALID_STATE' | 'MISTAKE_NOT_FOUND' | 'MISTAKE_CONFLICT' | 'MISTAKE_RETIRED' | 'DUPLICATE_MISTAKE' | 'STATS_OVERFLOW' | 'EXPORT_TOO_LARGE' | 'EXPORT_FAILED' | 'ARCHIVE_FAILED';
export type ArchiveResult<T> = { ok:true; value:T } | { ok:false; error:ArchiveError };
export interface ArchiveExportResult { cancelled: boolean; filePath: string | null; exported: number }
