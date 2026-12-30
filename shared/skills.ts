/** Strategy skills that Claude learns from the user's own videos (local file or YouTube link). */
export interface StrategySkill { id: string; slug: string; title: string; description: string; source: string; createdAt: string; enabled: boolean }
export interface StrategySkillFull extends StrategySkill { markdown: string }
/** What Claude understood from a video. Nothing is kept until the user presses save. */
export interface StrategyDraft { id: string; title: string; description: string; summary: string; markdown: string; source: string; engine: 'gemini' | 'local' | 'text' }
export type LearnStage = 'idle' | 'setup' | 'watch' | 'download' | 'frames' | 'transcribe' | 'thinking' | 'saving';
export interface LearnStatus { stage: LearnStage; progress: number | null; error: SkillError | null; draft: StrategyDraft | null; note: SkillError | null }
export type LearnRequest = { source: 'file'; language: 'auto' | 'kk' | 'ru' | 'en' } | { source: 'youtube'; url: string; language: 'auto' | 'kk' | 'ru' | 'en' };
export type SkillError = 'NEEDS_SETUP' | 'BAD_URL' | 'BAD_VIDEO' | 'PRIVATE_VIDEO' | 'NOT_STRATEGY' | 'GEMINI_FAILED' | 'DOWNLOAD_FAILED' | 'TRANSCRIBE_FAILED' | 'TOO_LONG' | 'NO_CLI' | 'AUTH'
  | 'TIMEOUT' | 'BUSY' | 'FAILED' | 'VALIDATION_ERROR' | 'CANCELLED' | 'NOT_FOUND';
export const skillErrors: SkillError[] = ['NEEDS_SETUP', 'BAD_URL', 'BAD_VIDEO', 'PRIVATE_VIDEO', 'NOT_STRATEGY', 'GEMINI_FAILED', 'DOWNLOAD_FAILED', 'TRANSCRIBE_FAILED', 'TOO_LONG', 'NO_CLI', 'AUTH',
  'TIMEOUT', 'BUSY', 'FAILED', 'VALIDATION_ERROR', 'CANCELLED', 'NOT_FOUND'];
export type SkillResult<T> = { ok: true; value: T } | { ok: false; error: SkillError };
export const YOUTUBE_URL = /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|shorts\/|live\/)|youtu\.be\/)[A-Za-z0-9_-]{6,}([?&#]\S*)?$/;

/** The first YouTube link inside a chat message. */
export const findYoutube = (text: string): string | null => text.match(/https?:\/\/\S+/g)?.map(u => u.replace(/^http:/, 'https:').replace(/[),.;!»"']+$/, '')).find(u => YOUTUBE_URL.test(u)) ?? null;

export function parseLearn(raw: unknown): LearnRequest {
  const v = raw as Record<string, unknown> | null;
  if (!v || typeof v !== 'object' || !['auto', 'kk', 'ru', 'en'].includes(String(v.language))) throw new Error('VALIDATION_ERROR');
  const language = v.language as LearnRequest['language'];
  if (v.source === 'file') return { source: 'file', language };
  if (v.source === 'youtube' && typeof v.url === 'string' && v.url.length <= 300 && YOUTUBE_URL.test(v.url.trim())) return { source: 'youtube', url: v.url.trim(), language };
  throw new Error(v.source === 'youtube' ? 'BAD_URL' : 'VALIDATION_ERROR');
}

/** Lowercase-hyphen skill name, as Claude skills require (max 64 characters). */
export function skillSlug(text: string): string {
  const latin = text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return latin.length >= 3 ? latin : `strategy-${Date.now().toString(36)}`;
}
