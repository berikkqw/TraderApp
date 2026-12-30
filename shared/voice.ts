/** Push-to-talk for the Claude assistant: local Whisper turns the user's speech into text. Replies are text only. */
export type HearLanguage = 'auto' | 'kk' | 'ru' | 'en';
export interface VoiceStatus { ready: boolean; phase: 'idle' | 'installing' | 'downloading'; error: string | null; /** The bigger speech model: downloaded and switched on. */ precise?: boolean }
export interface HearRequest { audio: Uint8Array; mimeType: 'audio/webm'; language: HearLanguage }
export type VoiceError = 'VOICE_MISSING' | 'MODEL_MISSING' | 'PYTHON_MISSING' | 'DOWNLOAD_FAILED' | 'BUSY' | 'TIMEOUT' | 'NETWORK' | 'FAILED' | 'VALIDATION_ERROR' | 'CANCELLED' | 'CLOUD_KEY';
export const voiceErrors: VoiceError[] = ['VOICE_MISSING', 'MODEL_MISSING', 'PYTHON_MISSING', 'DOWNLOAD_FAILED', 'BUSY', 'TIMEOUT', 'NETWORK', 'FAILED', 'VALIDATION_ERROR', 'CANCELLED', 'CLOUD_KEY'];
export type VoiceResult<T> = { ok: true; value: T } | { ok: false; error: VoiceError };
export const MAX_HEAR_BYTES = 4 * 1024 * 1024;

export function parseHear(raw: unknown): HearRequest {
  const v = raw as Partial<HearRequest> | null;
  if (!v || v.mimeType !== 'audio/webm' || !(v.audio instanceof Uint8Array) || v.audio.byteLength < 16 || v.audio.byteLength > MAX_HEAR_BYTES
    || v.audio[0] !== 0x1a || v.audio[1] !== 0x45 || v.audio[2] !== 0xdf || v.audio[3] !== 0xa3
    || !['auto', 'kk', 'ru', 'en'].includes(String(v.language))) throw new Error('VALIDATION_ERROR');
  return { audio: v.audio, mimeType: 'audio/webm', language: v.language as HearLanguage };
}
