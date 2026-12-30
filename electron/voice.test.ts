import { describe, expect, it } from 'vitest';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseHear } from '../shared/voice.js';
import { mapVoiceError, VoiceService } from './voice.js';

const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Array(20).fill(1)]);

describe('voice', () => {
  it('accepts only short webm recordings with a known language', () => {
    expect(parseHear({ audio: webm, mimeType: 'audio/webm', language: 'kk' }).language).toBe('kk');
    expect(() => parseHear({ audio: new Uint8Array(30), mimeType: 'audio/webm', language: 'kk' })).toThrow('VALIDATION_ERROR');
    expect(() => parseHear({ audio: webm, mimeType: 'audio/webm', language: 'de' })).toThrow('VALIDATION_ERROR');
  });
  it('uses the precise model only when it is downloaded and switched on', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'traderapp-voice-')); writeFileSync(path.join(root, 'large-v3-turbo.ready'), '1');
    const voice = new VoiceService(root);
    expect((await voice.status()).precise).toBe(false);
    expect((await voice.setup(true)).precise).toBe(true);
    expect((await voice.setup(false)).precise).toBe(false);
    await expect(voice.setup('yes')).rejects.toThrow('VALIDATION_ERROR');
    voice.dispose(); rmSync(root, { recursive: true, force: true });
  });
  it('maps local engine errors to voice errors', () => {
    expect(mapVoiceError('LOCAL_PYTHON_MISSING')).toBe('PYTHON_MISSING');
    expect(mapVoiceError('BUSY')).toBe('BUSY');
  });
  it('is not ready before the speech module is installed', async () => {
    const voice = new VoiceService(path.join(tmpdir(), 'traderapp-voice-test-missing'));
    expect((await voice.status()).ready).toBe(false); expect('speak' in voice).toBe(false);
    voice.dispose();
  });
});
