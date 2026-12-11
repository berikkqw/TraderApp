export const companionSkins = ['terminal', 'bull', 'bear', 'quant', 'gold', 'bitcoin'] as const;
export type CompanionSkin = typeof companionSkins[number];
export interface AssistantPersonalization {
  name: string;
  skin: CompanionSkin;
  microphoneEnabled: boolean;
  handsFreeConsent: boolean;
  speechProvider: 'local' | 'openai';
  whisperModel: 'base' | 'small';
  recognitionLanguage: 'auto' | 'kk' | 'ru' | 'en';
  autoSpeak: boolean;
  voiceURI: string;
  rate: number;
  pitch: number;
  volume: number;
}
export const defaultPersonalization: AssistantPersonalization = {
  name: '', skin: 'terminal', microphoneEnabled: false, handsFreeConsent: false, recognitionLanguage: 'auto', speechProvider: 'local', whisperModel: 'small',
  autoSpeak: false, voiceURI: '', rate: 1, pitch: 1, volume: 0.8,
};
export function parsePersonalization(value: unknown): AssistantPersonalization {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('INVALID_REQUEST');
  const v = value as Record<string, unknown>;
  if (typeof v.name !== 'string' || v.name.trim().length > 32 || /[<>\n\r]/.test(v.name)
    || !companionSkins.includes(v.skin as CompanionSkin) || typeof v.microphoneEnabled !== 'boolean'
    || (v.handsFreeConsent !== undefined && typeof v.handsFreeConsent !== 'boolean')
    || (v.speechProvider !== undefined && !['local','openai'].includes(String(v.speechProvider)))
    || (v.whisperModel !== undefined && !['base','small'].includes(String(v.whisperModel)))
    || typeof v.autoSpeak !== 'boolean' || !['auto','kk','ru','en'].includes(String(v.recognitionLanguage))
    || typeof v.voiceURI !== 'string' || v.voiceURI.length > 500
    || typeof v.rate !== 'number' || !Number.isFinite(v.rate) || v.rate < 0.5 || v.rate > 2
    || typeof v.pitch !== 'number' || !Number.isFinite(v.pitch) || v.pitch < 0.5 || v.pitch > 2
    || typeof v.volume !== 'number' || !Number.isFinite(v.volume) || v.volume < 0 || v.volume > 1) throw new Error('INVALID_REQUEST');
  return { name: v.name.trim(), skin: v.skin as CompanionSkin, microphoneEnabled: v.microphoneEnabled, handsFreeConsent: v.handsFreeConsent === true,
    speechProvider: v.speechProvider === 'openai' ? 'openai' : 'local', whisperModel: v.whisperModel === 'base' ? 'base' : 'small',
    recognitionLanguage: v.recognitionLanguage as AssistantPersonalization['recognitionLanguage'], autoSpeak: v.autoSpeak,
    voiceURI: v.voiceURI, rate: v.rate, pitch: v.pitch, volume: v.volume };
}
export interface TranscriptionRequest { audio: Uint8Array; mimeType: 'audio/webm' }
export const MAX_RECORDING_BYTES = 4 * 1024 * 1024;
export const MAX_RECORDING_SECONDS = 60;
