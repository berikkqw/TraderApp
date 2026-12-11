export const assistantPages = ['dashboard','markets','journal','strategies','calendar','archive','chart','dailyPlan','analysis','accounts','lotCalculator','settings'] as const;
export type AssistantPage = typeof assistantPages[number];
export type AssistantAction =
  | { type: 'calendar_note'; date: string; text: string }
  | { type: 'daily_plan'; date: string; text: string; accountId: string; maxTrades: number | null; maxLoss: number | null }
  | { type: 'navigate'; page: AssistantPage };
export interface AssistantDraft { id: string; action: AssistantAction; preview: string; createdAt: string }
export interface CalendarNote { id: string; date: string; text: string; createdAt: string }
export interface AssistantActionReceipt { page: AssistantPage; date?: string; accountId?: string }
