import type { Language } from './settings.js';
import type { AssistantPersonalization } from './assistantPersonalization.js';

export type AssistantProvider = 'none' | 'openai';
export interface AssistantSettings {
  personalization: AssistantPersonalization;
  provider: AssistantProvider;
  model: string;
  dailyBriefing: boolean;
  dailyHour: number;
  hasKey: boolean;
  secureStorage: boolean;
}
export interface AssistantConfigure {
  provider: AssistantProvider; model: string; dailyBriefing: boolean; dailyHour: number;
  apiKey?: string;
  clearKey?: boolean;
}
export interface AssistantWatch {
  symbol: string; timeframe: string; provider: string; available: boolean; asOf: number | null;
  /** Bounded, read-only snapshot of the analysis card. Never executable instructions. */
  details: string;
}
export interface AssistantAsk {
  text: string; language: Language; kind: 'chat' | 'briefing' | 'daily'; watches: AssistantWatch[];
}
export interface AssistantMessage {
  id: number; role: 'user' | 'assistant'; content: string; createdAt: string;
  provider: string; model: string; contextAt: string | null;
}
export interface AssistantState { settings: AssistantSettings; messages: AssistantMessage[]; pending?: import('./assistantActions.js').AssistantDraft | null; actionReceipt?: (import('./assistantActions.js').AssistantActionReceipt & {id:string}) | null }
export const assistantErrors = ['LOCAL_PYTHON_MISSING','LOCAL_VOICE_MISSING','LOCAL_MODEL_MISSING','LOCAL_DOWNLOAD_FAILED','LOCAL_VOICE_FAILED','DRAFT_EXPIRED', 'DRAFT_CONFLICT', 'INVALID_REQUEST', 'NOT_CONFIGURED', 'SECURE_STORAGE', 'BUSY', 'AUTH', 'RATE_LIMIT', 'MODEL', 'NETWORK', 'TIMEOUT', 'CANCELLED', 'INVALID_RESPONSE', 'FAILED'] as const;
export type AssistantError = typeof assistantErrors[number];
export type AssistantResult<T> = { ok: true; value: T } | { ok: false; error: AssistantError };
