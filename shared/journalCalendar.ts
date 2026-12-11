import type { AccountCurrency } from './accounts.js';
import type { AccountSource } from './mt5.js';
import type { DailyPlan, Direction, TradeRevision } from './tradePlans.js';

export interface JournalInput {
  date: string; mood: number; marketNotes: string; wentWell: string; wentWrong: string; lessons: string;
  tags: string[]; attachmentIds: string[];
}
export interface JournalEntry extends Omit<JournalInput, 'mood'> {
  id: string; mood: number | null; legacyTitle: string; createdAt: string; updatedAt: string;
}
export interface JournalUpdate extends JournalInput, TradeRevision {}
export interface JournalQuery { search: string; dateFrom: string | null; dateTo: string | null; tag: string | null; page: number; pageSize: number }
export interface JournalSnapshot { entries: JournalEntry[]; total: number; page: number; pageSize: number; tags: string[] }

export type NewsImpact = 'low' | 'medium' | 'high';
/** Date and time are wall-clock values at this explicit fixed UTC offset. */
export interface NewsInput { date: string; time: string; utcOffsetMinutes: number; currency: string; impact: NewsImpact; title: string }
export interface NormalizedNewsInput { scheduledAt: string; currency: string; impact: NewsImpact; title: string }
export interface NewsEvent extends NormalizedNewsInput { id: string; createdAt: string; updatedAt: string }
export interface NewsUpdate extends NewsInput, TradeRevision {}
export interface NewsQuery { dateFrom: string; dateTo: string }
export interface NewsSnapshot { events: NewsEvent[]; utcOffsetMinutes: number }
export interface NewsImportPreview { token: string; events: NormalizedNewsInput[]; duplicates: number; totalRows: number }
export interface NewsImportResult { created: number; skipped: number }

export interface DailyAggregationTrade { id: string; accountId: string; currency: AccountCurrency; closedAt: string; pnlMinor: number }
export interface DailyCurrencyPnl { currency: AccountCurrency; tradeCount: number; pnlMinor: number }
export interface DailyAggregation { date: string; tradeCount: number; currencies: DailyCurrencyPnl[] }
export interface CalendarCurrencySummary extends DailyCurrencyPnl {
  winDays: number; lossDays: number; breakevenDays: number;
  bestDay: { date: string; pnlMinor: number } | null; worstDay: { date: string; pnlMinor: number } | null;
}
export interface CalendarAggregation { month: string; tradeCount: number; days: DailyAggregation[]; summaries: CalendarCurrencySummary[] }
export interface CalendarDay extends DailyAggregation { noteCount?: number; journalCount: number; planCount: number; events: NewsEvent[];
  tradePreviews?: { id:string; symbol:string; currency:AccountCurrency; pnlMinor:number }[] }
export interface CalendarMonthQuery { month: string; accountId: string | null }
export interface CalendarMonthSnapshot extends Omit<CalendarAggregation, 'days'> {
  days: CalendarDay[]; accountId: string | null; utcOffsetMinutes: number;
  accounts: { id: string; name: string; currency: AccountCurrency }[];
}
export interface CalendarDayQuery { date: string; accountId: string | null }
export interface CalendarTrade extends DailyAggregationTrade {
  accountName: string; symbol: string; side: Direction; source: AccountSource; entry: number; exitPrice: number | null; lots: number;
}
export interface CalendarPlan extends DailyPlan { accountName: string; currency: AccountCurrency }
export interface CalendarDayDetail extends CalendarDayQuery {
  utcOffsetMinutes: number; trades: CalendarTrade[]; plans: CalendarPlan[]; journals: JournalEntry[]; events: NewsEvent[];
}
export type JournalCalendarError = 'VALIDATION_ERROR' | 'ACCOUNT_NOT_FOUND' | 'JOURNAL_NOT_FOUND' | 'JOURNAL_CONFLICT' | 'NEWS_NOT_FOUND' | 'NEWS_CONFLICT' | 'DUPLICATE_NEWS' | 'ATTACHMENT_INVALID' | 'CSV_INVALID' | 'CSV_TOO_LARGE' | 'IMPORT_EXPIRED' | 'STATS_OVERFLOW' | 'JOURNAL_CALENDAR_FAILED';
export type JournalCalendarResult<T> = { ok: true; value: T } | { ok: false; error: JournalCalendarError };
