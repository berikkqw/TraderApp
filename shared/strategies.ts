import type { AccountCurrency } from './accounts.js';
import type { Language } from './settings.js';

export const ruleGroups = ['htfBias', 'structure', 'liquidity', 'entryTrigger', 'risk', 'session'] as const;
export type RuleGroup = typeof ruleGroups[number];
export const tradeSessions = ['asia', 'london', 'newYork', 'overlap', 'other'] as const;
export type TradeSession = typeof tradeSessions[number];
export const strategyLimits = { name: 100, description: 10000, ruleText: 2000, rules: 100, tags: 20, tagLength: 40 } as const;

export interface StrategyRuleInput {
  /** Omit for a new rule. Existing IDs retain their historical trade references. */
  id?: string;
  text: string;
  group: RuleGroup;
  required: boolean;
}
export interface StrategyInput {
  name: string;
  description: string;
  markets: string[];
  timeframes: string[];
  /** Array position defines rule order. */
  rules: StrategyRuleInput[];
}
export interface StrategyRule extends Required<StrategyRuleInput> {
  sortOrder: number;
  translations: Partial<Record<Language, string>> | null;
}
export interface StrategySummary {
  id: string;
  name: string;
  description: string;
  markets: string[];
  timeframes: string[];
  isTemplate: boolean;
  templateKey: 'smc' | 'ict' | 'ict2' | 'snr' | 'ict-smc-h1' | 'trend' | null;
  translations: Partial<Record<Language, { name: string; description: string }>> | null;
  ruleCount: number;
  requiredRuleCount: number;
  createdAt: string;
  updatedAt: string;
}
export interface Strategy extends StrategySummary { rules: StrategyRule[] }
export interface StrategyRevision { id: string; expectedUpdatedAt: string }
export interface StrategyUpdate extends StrategyInput, StrategyRevision {}
export interface StrategyClone extends StrategyRevision { language: Language; name?: string }

/** Net realized P&L and original money risk are both in the account currency. */
export interface StatsTrade {
  id: string;
  status: 'open' | 'closed';
  currency: AccountCurrency;
  pnlMinor: number;
  initialRiskMinor: number | null;
  session: TradeSession | null;
}
export interface CurrencyProfitFactor {
  currency: AccountCurrency;
  tradeCount: number;
  grossProfitMinor: number;
  grossLossMinor: number;
  profitFactor: number | null;
  state: 'finite' | 'noLosses' | 'noMovement';
}
export interface StrategyStats {
  tradeCount: number;
  openTradeCount: number;
  wins: number;
  losses: number;
  breakeven: number;
  /** Percentage in 0..100; null without closed trades. */
  winRate: number | null;
  avgR: number | null;
  rSampleCount: number;
  profitFactors: CurrencyProfitFactor[];
  /** Highest closed-trade win rate; ties use sample count then tradeSessions order. */
  bestSession: { session: TradeSession; winRate: number; tradeCount: number } | null;
  missingSessionCount: number;
}
export interface StrategyDetails { strategy: Strategy; stats: StrategyStats }
export type StrategyError = 'VALIDATION_ERROR' | 'STRATEGY_NOT_FOUND' | 'STRATEGY_CONFLICT' | 'TEMPLATE_READ_ONLY' | 'STRATEGY_SAVE_FAILED' | 'STATS_OVERFLOW';
export type StrategyResult<T> = { ok: true; value: T } | { ok: false; error: StrategyError };

export function strategyText(strategy: StrategySummary, language: Language) {
  return strategy.translations?.[language] ?? { name: strategy.name, description: strategy.description };
}
export function strategyRuleText(rule: StrategyRule, language: Language): string {
  return rule.translations?.[language] ?? rule.text;
}
