import { existsSync } from 'node:fs';
import path from 'node:path';
import { LocalAI } from './local-ai.js';
import type { CloudVoice } from './cloud-voice.js';
import { parseHear, type VoiceStatus } from '../shared/voice.js';

const MODEL = 'small' as const;
/** Bigger model that hears Kazakh words far better; the user downloads it from Settings. */
const PRECISE = 'large-v3-turbo' as const;
const errorMap: Record<string, string> = {
  LOCAL_VOICE_MISSING: 'VOICE_MISSING', LOCAL_MODEL_MISSING: 'MODEL_MISSING', LOCAL_PYTHON_MISSING: 'PYTHON_MISSING',
  LOCAL_DOWNLOAD_FAILED: 'DOWNLOAD_FAILED', LOCAL_VOICE_FAILED: 'FAILED', INVALID_RESPONSE: 'FAILED',
};
export const mapVoiceError = (code: string) => errorMap[code] ?? code;

/** Push-to-talk: local Whisper turns the user's speech into text. */
export class VoiceService {
  readonly local: LocalAI;
  constructor(readonly root: string, local?: LocalAI, readonly cloud?: CloudVoice) {
    this.local = local ?? new LocalAI(root, (() => Promise.reject(new Error('offline'))) as typeof fetch);
  }
  async status(): Promise<VoiceStatus> {
    const s = await this.local.status();
    const ready = existsSync(path.join(this.root, 'voice2.ready')) && s.readyModels.includes(MODEL) && existsSync(this.local.python);
    const precise = s.readyModels.includes(PRECISE) && existsSync(path.join(this.root, 'precise.on'));
    return { ready, precise, phase: s.phase === 'installing' || s.phase === 'downloading' ? s.phase : 'idle', error: s.error ? mapVoiceError(s.error) : null };
  }
  async setup(precise?: unknown): Promise<VoiceStatus> {
    if (precise !== undefined && typeof precise !== 'boolean') throw new Error('VALIDATION_ERROR');
    if (precise !== undefined) {
      const { mkdir, writeFile, rm } = await import('node:fs/promises'), flag = path.join(this.root, 'precise.on');
      await mkdir(this.root, { recursive: true });
      if (precise) await writeFile(flag, '1'); else await rm(flag, { force: true });
      if (!precise || (await this.local.status()).readyModels.includes(PRECISE)) return this.status();
    }
    try { this.local.prepare(precise ? PRECISE : MODEL); } catch (e) { throw new Error(mapVoiceError(e instanceof Error ? e.message : 'FAILED')); }
    void this.markWhenReady();
    return this.status();
  }
  private async markWhenReady() {
    for (let i = 0; i < 60 * 60; i++) {
      await new Promise(r => setTimeout(r, 2000));
      const s = await this.local.status();
      if (s.phase !== 'idle') continue;
      if (!s.error && s.readyModels.includes(MODEL)) {
        const { writeFile } = await import('node:fs/promises');
        await writeFile(path.join(this.root, 'voice2.ready'), '1').catch(() => {});
      }
      return;
    }
  }
  async hear(raw: unknown): Promise<{ text: string; language?: string }> {
    const request = parseHear(raw);
    const controller = new AbortController();
    const model = (await this.status()).precise ? PRECISE : MODEL;
    try { return await this.local.transcribe(request.audio, request.language, model, controller.signal, 'Claude'); }
    catch (e) { throw new Error(mapVoiceError(e instanceof Error ? e.message : 'FAILED')); }
  }
  dispose() { this.local.dispose(); }
}
