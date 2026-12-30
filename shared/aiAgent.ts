/** TraderApp AI helper (Claude): runs the local Claude Code CLI with the user's own Claude login. */
export type AiKind = 'chat' | 'daily' | 'news' | 'chart';
export const chartTimeframes = ['M5', 'M15', 'H1', 'H4', 'D1'] as const;
export type ChartTimeframe = typeof chartTimeframes[number];
export interface ChartTarget { symbol: string; timeframe: ChartTimeframe }
export type AiAction =
  | { type: 'add_mistake'; text: string }
  | { type: 'day_plan'; date: string; text: string }
  | { type: 'strategy'; title: string; body: string }
  | { type: 'analyze_chart'; symbol: string; timeframe: ChartTimeframe }
  | { type: 'navigate'; page: 'dashboard' | 'accounts' | 'dailyPlan' | 'strategies' | 'lotCalculator' | 'journal' | 'archive' | 'news' | 'settings' };
export interface AiTurn { role: 'user' | 'assistant'; text: string }
export interface AiAsk { kind: AiKind; text: string; language: 'kk' | 'ru' | 'en'; history: AiTurn[]; context: string; today: string; voice?: boolean; chart?: ChartTarget; strategyId?: string; replyLanguage?: string }
export type MarkTone = 'bull' | 'bear' | 'liquidity' | 'neutral';
/** What Claude draws on the chart. Times are UTC seconds. */
export type AiMark = { label: string; tone: MarkTone } & (
  | { type: 'zone'; from: number; to: number; high: number; low: number }
  | { type: 'level'; from: number; price: number }
  | { type: 'line'; from: number; fromPrice: number; to: number; toPrice: number }
  | { type: 'fib'; from: number; fromPrice: number; to: number; toPrice: number }
  | { type: 'path'; points: { time: number; price: number }[] }
  | { type: 'mark'; time: number; price: number });
export interface AiReply { reply: string; /** What the user really said, with speech-recognition mistakes repaired. */ heard?: string; actions: AiAction[]; lang?: string; marks?: AiMark[] }
export interface AiStatus { available: boolean }
export type AiError = 'NO_CLI' | 'AUTH' | 'TIMEOUT' | 'BUSY' | 'FAILED' | 'VALIDATION_ERROR' | 'CHART_UNAVAILABLE' | 'NO_STRATEGY';
export type AiResult<T> = { ok: true; value: T } | { ok: false; error: AiError };
export const aiPages = ['dashboard', 'accounts', 'dailyPlan', 'strategies', 'lotCalculator', 'journal', 'archive', 'news', 'settings'] as const;
