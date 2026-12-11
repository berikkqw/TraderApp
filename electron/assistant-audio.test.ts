import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, runMigrations } from './db.js';
import { migrations } from './migrations/index.js';
import { AssistantService } from './assistant.js';
import { allowAssistantMicrophone, parseRecording } from './assistant-audio.js';
import { defaultPersonalization, parsePersonalization, MAX_RECORDING_BYTES } from '../shared/assistantPersonalization.js';

let db: Database.Database, service: AssistantService;
const cipher = { available: () => true, encrypt: (s: string) => Buffer.from(s), decrypt: (s: Buffer) => s.toString() };
const transport = vi.fn<typeof fetch>();
const audio = new Uint8Array([0x1a,0x45,0xdf,0xa3, ...Array(20).fill(0)]);
function setup() {
  service.configure({ provider: 'none', model: '', apiKey: 'test-audio-key', dailyBriefing: false, dailyHour: 9 });
  service.personalize({ ...defaultPersonalization, microphoneEnabled: true, speechProvider:'openai', recognitionLanguage: 'kk' });
}
beforeEach(() => { db = openDatabase(':memory:'); transport.mockReset().mockImplementation(async () => new Response(JSON.stringify({ text: 'Өтімділік деген не?' }))); service = new AssistantService(db, cipher, { snapshot: async () => ({ fetchedAt: '', quotes: [] }) }, transport); });
afterEach(() => { service.dispose(); db.close(); vi.useRealTimers(); });

describe('assistant personalization', () => {
  it('upgrades without a fixed name, preserves the encrypted key and history', () => {
    db.close(); db = openDatabase(':memory:', migrations.slice(0,17));
    db.prepare('UPDATE assistant_config SET encrypted_key=?').run(Buffer.from('preserve-key'));
    runMigrations(db); service = new AssistantService(db, cipher, { snapshot: async () => ({ fetchedAt: '', quotes: [] }) }, transport);
    expect(service.state().settings).toMatchObject({ hasKey: true, personalization: defaultPersonalization });
    const saved = service.personalize({ ...defaultPersonalization, name: '  Kaito  ', skin: 'bull', rate: 1.5, volume: .3 });
    expect(saved.settings.personalization).toMatchObject({ name: 'Kaito', skin: 'bull', rate: 1.5, volume: .3 });
    service = new AssistantService(db, cipher, { snapshot: async () => ({ fetchedAt: '', quotes: [] }) }, transport);
    expect(service.state().settings.personalization.name).toBe('Kaito');
    expect(service.configure({ provider: 'none', model: '', dailyBriefing: false, dailyHour: 9 }).settings.personalization.name).toBe('Kaito');
  });
  it.each([{ name: '<script>' }, { name: 'x'.repeat(33) }, { name: 'a\nb' }, { skin: 'unknown' }, { microphoneEnabled: 'true' }, { autoSpeak: 1 }, { rate: NaN }, { rate: 5 }, { pitch: 0 }, { volume: -1 }, { recognitionLanguage: 'fr' }, { voiceURI: 'x'.repeat(501) }])('validates preferences %j', change => {
    expect(() => parsePersonalization({ ...defaultPersonalization, ...change })).toThrow('INVALID_REQUEST');
  });
});
describe('microphone permission boundaries', () => {
  const url = 'file:///C:/app/dist/index.html';
  const details = { isMainFrame: true, requestingUrl: url, mediaType: 'audio' };
  it('allows only enabled trusted audio requests/checks', () => {
    expect(allowAssistantMicrophone(true,true,url,details)).toBe(true);
    expect(allowAssistantMicrophone(true,true,url,{ isMainFrame: true, requestingUrl: url, mediaTypes: ['audio'] })).toBe(true);
    expect(allowAssistantMicrophone(false,true,url,details)).toBe(false);
    expect(allowAssistantMicrophone(true,false,url,details)).toBe(false);
  });
  it.each([{ isMainFrame: false }, { requestingUrl: 'file:///C:/evil.html' }, { requestingUrl: 'https://evil.example/' }, { mediaType: 'video' }, { mediaType: 'unknown' }, { mediaType: undefined, mediaTypes: ['video','audio'] }])('rejects other media/frame/origin %j', change => {
    expect(allowAssistantMicrophone(true,true,url,{ ...details, ...change })).toBe(false);
  });
});
describe('read-only audio transcription', () => {
  it('requires consent and a saved key, even for a local chat model', async () => {
    await expect(service.transcribe({ audio, mimeType: 'audio/webm' })).rejects.toThrow('NOT_CONFIGURED');
    service.personalize({ ...defaultPersonalization, microphoneEnabled: true, speechProvider:'openai' });
    await expect(service.transcribe({ audio, mimeType: 'audio/webm' })).rejects.toThrow('NOT_CONFIGURED');
    expect(transport).not.toHaveBeenCalled();
  });
  it('uses multipart transcription with the chosen language; never persists audio or sends a chat', async () => {
    setup(); const result = await service.transcribe({ audio, mimeType: 'audio/webm' });
    expect(result.text).toBe('Өтімділік деген не?');
    const [url, options] = transport.mock.calls[0]; expect(url).toBe('https://api.openai.com/v1/audio/transcriptions');
    const form = options!.body as FormData;
    expect(form.get('model')).toBe('gpt-4o-mini-transcribe'); expect(form.get('language')).toBe('kk');
    expect(form.get('file')).toBeInstanceOf(Blob); expect((form.get('file') as File).name).toBe('speech.webm');
    expect(options?.redirect).toBe('error'); expect(options?.headers).not.toHaveProperty('Content-Type');
    expect(service.state().messages).toHaveLength(0); expect(transport).toHaveBeenCalledTimes(1);
  });
  it('lets the provider detect the language and blocks insecure keys', async () => {
    setup(); service.personalize({ ...defaultPersonalization, microphoneEnabled: true, speechProvider:'openai' });
    await service.transcribe({ audio, mimeType: 'audio/webm' });
    expect((transport.mock.calls[0][1]?.body as FormData).has('language')).toBe(false);
    service = new AssistantService(db, { ...cipher, available: () => false }, { snapshot: async () => ({ fetchedAt:'',quotes:[] }) },transport);
    await expect(service.transcribe({ audio, mimeType: 'audio/webm' })).rejects.toThrow('SECURE_STORAGE');
  });
  it.each([null, { audio: [1,2], mimeType: 'audio/webm' }, { audio, mimeType: 'video/mp4' }, { audio: new Uint8Array(32), mimeType: 'audio/webm' }, { audio: new Uint8Array(MAX_RECORDING_BYTES + 1), mimeType: 'audio/webm' }])('rejects malformed/oversized payload', value => {
    expect(() => parseRecording(value)).toThrow('INVALID_REQUEST');
  });
  it.each([['',200,'INVALID_RESPONSE'],['{}',200,'INVALID_RESPONSE'],['{"text":""}',200,'INVALID_RESPONSE'],['secret error',401,'AUTH'],['quota detail',429,'RATE_LIMIT'],['down',503,'NETWORK']])('maps response safely', async (body,status,expected) => {
    setup(); transport.mockResolvedValue(new Response(String(body), { status: Number(status) }));
    await expect(service.transcribe({ audio, mimeType: 'audio/webm' })).rejects.toThrow(String(expected));
  });
  it('supports cancellation and blocks competing work', async () => {
    setup(); transport.mockImplementation(async (_url, options) => new Promise((_resolve,reject) => options!.signal!.addEventListener('abort', () => reject(new Error('aborted')))));
    const pending = service.transcribe({ audio, mimeType: 'audio/webm' });
    await vi.waitFor(() => expect(transport).toHaveBeenCalled());
    expect(() => service.personalize(defaultPersonalization)).toThrow('BUSY');
    await expect(service.transcribe({ audio, mimeType: 'audio/webm' })).rejects.toThrow('BUSY');
    service.cancel(); await expect(pending).rejects.toThrow('CANCELLED'); expect(service.state().messages).toEqual([]);
  });
  it('times out in one minute', async () => {
    vi.useFakeTimers(); setup(); transport.mockImplementation(async (_url, options) => new Promise((_resolve,reject) => options!.signal!.addEventListener('abort', () => reject(new Error('abort')))));
    const pending = expect(service.transcribe({ audio, mimeType: 'audio/webm' })).rejects.toThrow('TIMEOUT');
    await vi.advanceTimersByTimeAsync(60001); await pending;
  });
});
