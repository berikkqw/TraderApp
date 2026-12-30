import type { IpcMainInvokeEvent } from 'electron';
import { voiceErrors, type VoiceError, type VoiceResult } from '../../shared/voice.js';
import type { VoiceService } from '../voice.js';
import { handleIpc } from './handle.js';

async function result<T>(operation: () => T | Promise<T>): Promise<VoiceResult<T>> {
  try { return { ok: true, value: await operation() }; }
  catch (error) { const code = error instanceof Error ? error.message : ''; return { ok: false, error: voiceErrors.includes(code as VoiceError) ? code as VoiceError : 'FAILED' }; }
}

export function registerVoiceIpc(trusted: (event: IpcMainInvokeEvent) => boolean, voice: VoiceService): void {
  handleIpc('voice:status', trusted, () => result(() => voice.status()));
  handleIpc('voice:setup', trusted, request => result(() => voice.setup((request as { precise?: unknown } | undefined)?.precise)));
  handleIpc('voice:hear', trusted, request => result(() => voice.hear(request)));
  handleIpc('voice:cloud-status', trusted, () => result(() => ({ configured: voice.cloud?.configured() ?? false })));
  handleIpc('voice:cloud-key', trusted, request => result(() => { if (!voice.cloud) throw new Error('FAILED'); return voice.cloud.setKey((request as { key?: unknown } | null)?.key); }));
}
