export const whisperModels = ['base', 'small', 'large-v3-turbo'] as const;
export type WhisperModel = typeof whisperModels[number];
export type LocalChatModel = 'qwen3:4b';
export type LocalAIRequest = { action: 'status' | 'install' | 'download' | 'pull' | 'cancel'; model: WhisperModel; chatModel?:LocalChatModel };
export interface LocalAIStatus {
  phase: 'idle' | 'installing' | 'downloading' | 'chatDownloading';
  error: string | null;
  progressPercent: number | null;
  voiceInstalled: boolean;
  readyModels: WhisperModel[];
  ollamaAvailable: boolean;
  models: string[];
}
