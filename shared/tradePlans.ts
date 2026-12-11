import type { AccountCurrency } from './accounts.js';
import type { AccountSource } from './mt5.js';
import type { LotCalculation } from './lotCalculator.js';

export type TradeStatus = 'planned' | 'open' | 'closed' | 'expired' | 'cancelled';
export type Direction = 'buy' | 'sell';
export type ComplianceFlag = 'UNPLANNED_TRADE' | 'LOT_DEVIATION' | 'OVERSIZED_LOT' | 'SL_MOVED' | 'SL_REMOVED' | 'TP_CHANGED' | 'ENTRY_SLIPPAGE' | 'DAILY_TRADE_LIMIT' | 'DAILY_LOSS_LIMIT' | 'AMBIGUOUS_MATCH';
export interface DisciplineSettings {
  minRiskReward: number;
  maxRiskPercent: number;
  planValidityMinutes: number;
  /** Maximum entry difference in instrument pips/points. */
  entryTolerancePips: number;
  lotDeviationPercent: number;
}
export const defaultDisciplineSettings: DisciplineSettings = { minRiskReward: 2, maxRiskPercent: 1, planValidityMinutes: 60, entryTolerancePips: 3, lotDeviationPercent: 5 };
export interface InstrumentBias { instrumentId: string; bias: 'bullish' | 'bearish' | 'neutral'; keyLevels: string }
export interface DailyPlanInput {
  accountId: string; date: string;
  biases: InstrumentBias[]; maxTrades: number; maxLossMinor: number;
  strategyIds: string[]; news: { text: string; eventId: string | null }[]; notes: string;
}
export interface DailyPlan extends DailyPlanInput { id: string; updatedAt: string }
export interface PlanningContext { accountId: string; date: string }
export interface RuleCheck { ruleId: string | null; text: string; checked: boolean; required: boolean; postHoc: boolean }
export interface PlanMatchCandidate {
  id: string; accountId: string; symbol: string; side: Direction;
  /** Explicit instrument mapping for broker aliases; suffix normalization still applies. */
  canonicalSymbol?: string;
  createdAt: string; validUntil: string; entry: number; stopLoss: number; takeProfit: number; lots: number;
  /** Absolute price distance, snapshotted when saving. */
  entryTolerance: number; lotDeviationPercent: number;
  status: TradeStatus;
}
export interface BrokerTradeObservation {
  accountId: string; symbol: string; side: Direction; openedAt: string;
  canonicalSymbol?: string;
  /** undefined: broker did not supply it; null/0: broker observed no stop or target. */
  entry: number; lots: number; stopLoss: number | null | undefined; takeProfit: number | null | undefined;
}
export interface TradeRecord {
  id: string; accountId: string; accountSource: AccountSource; currency: AccountCurrency;
  strategyId: string | null; instrumentId: string | null; symbol: string; side: Direction;
  status: TradeStatus; source: AccountSource; externalTicket: string | null; externalPositionId: string | null;
  entry: number; stopLoss: number | null; takeProfit: number | null; lots: number; exitPrice: number | null;
  pnlMinor: number; floatingPnlMinor: number | null; openedAt: string; closedAt: string | null;
  createdAt: string; updatedAt: string; validUntil: string | null;
  planEntry: number | null; planSl: number | null; planTp: number | null; planLots: number | null;
  isPlanned: boolean; complianceFlags: ComplianceFlag[]; candidatePlanIds: string[];
  setup: string; screenshotId: string | null; notes: string; emotionRating: number | null; emotionText: string;
  needsReview: boolean; rules: RuleCheck[]; mistakeIds: string[];
  /** Price-to-money values frozen at plan creation, in account currency. */
  pipSize: number | null; pipValue: number | null;
}
export interface DisciplineSummary {
  tradesToday: number; realizedPnlMinor: number; unplannedThisWeek: number;
  complianceRate: number | null; executedCount: number;
}
export interface MistakeOption { id: string; code: string; nameRu: string; nameKk: string; retiredAt?: string | null }
export interface PlanningSnapshot {
  dailyPlan: DailyPlan | null; settings: DisciplineSettings; trades: TradeRecord[];
  discipline: DisciplineSummary; mistakes: MistakeOption[];
}
export interface TradePlanInput {
  accountId: string; instrumentId: string; strategyId: string; side: Direction;
  checkedRuleIds: string[]; setup: string; screenshotId: string;
  entry: number; stopLoss: number; takeProfit: number; riskPercent: number; conversionRate?: number;
}
export type ValidationCode = 'DAILY_PLAN_REQUIRED' | 'REQUIRED_RULES' | 'SETUP_REQUIRED' | 'SCREENSHOT_REQUIRED' | 'CALCULATION_INVALID' | 'BELOW_MIN_LOT' | 'MIN_RR' | 'MAX_RISK' | 'DAILY_LOSS_LIMIT' | 'DAILY_TRADE_LIMIT';
export interface TradeValidationInput {
  requiredRuleIds: readonly string[]; checkedRuleIds: readonly string[];
  setup: string; hasScreenshot: boolean; calculation: LotCalculation | null;
  riskPercent: number; settings: DisciplineSettings;
  dailyPlan: { maxTrades: number; maxLossMinor: number } | null;
  tradesToday: number; realizedPnlMinor: number;
}
export interface TradeRevision { id: string; expectedUpdatedAt: string }
export interface TradeReviewInput extends TradeRevision {
  strategyId: string | null; checkedRuleIds: string[]; setup: string; screenshotId: string | null;
  mistakeIds: string[]; emotionRating: number | null; emotionText: string; notes: string;
}
export interface TradeCloseInput extends TradeReviewInput { exitPrice: number; pnlMinor: number }
export interface TradeLinkInput extends TradeRevision { planId: string; expectedPlanUpdatedAt: string }
export type PlanningError = 'PROP_HISTORY_LOCKED' | 'VALIDATION_ERROR' | 'ACCOUNT_NOT_FOUND' | 'TRADE_NOT_FOUND' | 'STRATEGY_NOT_FOUND' | 'INSTRUMENT_NOT_FOUND' | 'NEWS_NOT_FOUND' | 'TRADE_CONFLICT' | 'PLAN_BLOCKED' | 'INVALID_STATE' | 'BROKER_READ_ONLY' | 'LINK_NOT_ALLOWED' | 'SCREENSHOT_INVALID' | 'PLANNING_FAILED';
export type PlanningResult<T> = { ok: true; value: T } | { ok: false; error: PlanningError; issues?: ValidationCode[] };
export interface ScreenshotAttachment { id: string; preview: string }
