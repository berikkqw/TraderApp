import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AiAgent, buildPrompt, candleRange, parseMarks, validateAsk } from './ai-agent.js';
import { ChartFeed } from './chart-feed.js';
import { CloudVoice } from './cloud-voice.js';
import { DrawingFiles } from './drawing-files.js';
import { SkillLearner, SkillStore } from './skills.js';
import { VideoWatcher } from './video-watch.js';
import { findYoutube } from '../shared/skills.js';

const temp = () => mkdtemp(path.join(tmpdir(), 'traderapp-3-'));
const csv = 'symbol=XAUUSD timeframe=H1 bars=2\n2026-12-23 10:00,2600.00,2610.00,2595.00,2605.00,100\n2026-12-23 11:00,2605.00,2620.00,2601.00,2618.00,120';
const ask = { kind: 'chart', text: 'go', language: 'kk', history: [], context: '{}', today: '2026-12-24', chart: { symbol: 'XAUUSD', timeframe: 'H1' }, strategyId: 'abc123def' };
const envelope = (value: unknown) => JSON.stringify({ type: 'result', is_error: false, result: JSON.stringify(value) });

describe('Claude chart analysis', () => {
  it('needs a taught strategy', async () => {
    const run = vi.fn(async () => envelope({ reply: 'ok' }));
    const agent = new AiAgent(await temp(), () => 'claude.exe', run, { candles: async () => csv, strategy: () => null });
    await expect(agent.ask(ask)).rejects.toThrow('NO_STRATEGY');
    await expect(agent.ask({ ...ask, strategyId: undefined })).rejects.toThrow('NO_STRATEGY');
    expect(run).not.toHaveBeenCalled();
  });
  it('gives Claude the chosen strategy and returns only valid marks', async () => {
    let prompt = '';
    const agent = new AiAgent(await temp(), () => 'claude.exe', async (_e, _a, input) => { prompt = input; return envelope({ reply: 'Сыздым', marks: [
      { type: 'zone', from: '2026-12-23 10:00', to: '2026-12-23 11:00', high: 2600, low: 2610, label: 'Аймақ', tone: 'bull' },
      { type: 'level', from: '2026-12-23 10:00', price: 99999, label: 'far', tone: 'bear' }, { type: 'delete' }, 'x'] }); },
    { candles: async () => csv, strategy: id => (id === 'abc123def' ? { title: 'Sweep', body: 'RULES-HERE' } : null) });
    const r = await agent.ask(ask);
    expect(prompt).toContain('RULES-HERE');
    expect(r.marks).toEqual([{ type: 'zone', from: Date.UTC(2026, 11, 23, 5) / 1000, to: Date.UTC(2026, 11, 23, 6) / 1000, high: 2610, low: 2600, label: 'Аймақ', tone: 'bull' }]);
  });
  it('reads the price range from the candles', () => {
    expect(candleRange(csv)).toEqual({ low: 2595, high: 2620 });
    expect(parseMarks([{ type: 'path', points: [{ time: '2026-12-23 11:00', price: 2618 }, { time: '2026-12-24 09:00', price: 2630 }], tone: 'odd' }], candleRange(csv))[0]).toMatchObject({ type: 'path', tone: 'neutral' });
    expect(parseMarks('nope')).toEqual([]);
    expect(buildPrompt(validateAsk({ ...ask, kind: 'chat' }))).not.toContain('"marks"');
  });
});

describe('taught strategies', () => {
  it('saves a typed strategy and serves it only while it is on', async () => {
    const store = new SkillStore(await temp(), null);
    const skill = await store.create({ title: 'Менің SMC', body: 'H1 трендпен, өтімділік алынғаннан кейін кіру.' });
    expect(store.strategyText(skill.id)?.body).toContain('өтімділік');
    await store.toggle(skill.id, false);
    expect(store.strategyText(skill.id)).toBeNull();
    await expect(store.create({ title: '', body: 'short' })).rejects.toThrow('VALIDATION_ERROR');
  });
});

describe('drawing files', () => {
  const line = { id: 'a1', tool: 'trend', points: [{ time: 1, price: 2 }, { time: 3, price: 4 }], style: { color: '#ffffff' } };
  it('keeps drawings per symbol and rejects unsafe names', async () => {
    const dir = await temp(), files = new DrawingFiles(dir);
    expect(await files.load('XAUUSD')).toBeNull();
    await files.save('XAUUSD', [line]);
    expect(await files.load('XAUUSD')).toEqual([line]);
    expect(await files.load('EURUSD')).toBeNull();
    await expect(files.load('../x')).rejects.toThrow('VALIDATION_ERROR');
    expect(() => files.save('XAUUSD', [{ ...line, points: [] }])).toThrow('VALIDATION_ERROR');
    await writeFile(path.join(dir, 'chart-drawings', 's_EURUSD.json'), '{broken');
    await expect(files.load('EURUSD')).rejects.toThrow();
  });
});

describe('MT5 history', () => {
  const bar = { time: 1000, open: 1, high: 1, low: 1, close: 1, volume: 1 };
  it('steps back over gaps until it finds candles', async () => {
    const request = vi.fn().mockResolvedValueOnce({ symbol: 'XAUUSD', rows: [] }).mockResolvedValueOnce({ symbol: 'XAUUSD', rows: [bar] });
    const feed = new ChartFeed(async () => ({ request, close: () => {} }) as never);
    expect((await feed.older('XAUUSD', 'M1', 1_700_000_000)).candles).toEqual([bar]);
    expect(request.mock.calls[1]![1].to).toBe(request.mock.calls[0]![1].from);
    await expect(feed.older('XAUUSD', 'M1', -5)).rejects.toThrow('VALIDATION_ERROR');
    feed.close();
  });
});

describe('Gemini key', () => {
  const vault = { available: () => true, encrypt: (t: string) => Buffer.from(t).reverse(), decrypt: (d: Buffer) => Buffer.from(d).reverse().toString() };
  it('stores the Gemini key encrypted and removes it', async () => {
    const file = path.join(await temp(), 'k.bin'), cloud = new CloudVoice(file, vault);
    expect(cloud.apiKey()).toBeNull();
    await expect(cloud.setKey('short')).rejects.toThrow('VALIDATION_ERROR');
    await cloud.setKey('A'.repeat(39));
    expect(new CloudVoice(file, vault).apiKey()).toBe('A'.repeat(39));
    expect(await cloud.setKey('')).toEqual({ configured: false });
  });
});

describe('learning from a video', () => {
  const answer = { title: 'Sweep', slug: 'sweep', description: 'd', summary: 'Брат, көрдім.', markdown: '# Sweep\n' + 'Rule. '.repeat(60) };
  const local = { python: 'missing', root: '.' } as never;
  const wait = async (learner: SkillLearner) => { for (let i = 0; i < 200 && learner.current().stage !== 'idle'; i++) await new Promise(r => setTimeout(r, 10)); return learner.current(); };
  const link = { source: 'youtube', url: 'https://youtu.be/abcDEF12345', language: 'kk' };
  it('tells the strategy first and saves it only when asked', async () => {
    const store = new SkillStore(await temp(), null); let prompt = '';
    const google = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('oembed') ? { title: 'My video' } : { steps: [{ type: 'model_output', content: [{ type: 'text', text: 'NOTES 01:20 sweep of equal highs' }] }] })));
    const learner = new SkillLearner(await temp(), local, store, () => 'claude.exe', async (_e, _a, input) => { prompt = input; return envelope(answer); }, new VideoWatcher(() => 'k'.repeat(30), google as never));
    await learner.start(link, 'kk', async () => null);
    const done = await wait(learner);
    expect(done.draft).toMatchObject({ title: 'Sweep', summary: 'Брат, көрдім.', engine: 'gemini' });
    expect(prompt).toContain('NOTES 01:20'); expect(prompt).toContain('My video');
    expect(store.list()).toEqual([]);
    const saved = await learner.saveDraft({ title: 'Менікі', markdown: answer.markdown });
    expect(store.list().map(s => s.title)).toEqual(['Менікі']); expect(store.strategyText(saved.id)?.body).toContain('Rule.');
    expect(learner.current().draft).toBeNull();
    await expect(learner.saveDraft({ title: 'x', markdown: answer.markdown })).rejects.toThrow('NOT_FOUND');
  });
  it('reports a video without a strategy and can drop a draft', async () => {
    const store = new SkillStore(await temp(), null), google = async () => new Response(JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'NOT A TRADING VIDEO at all' }] }] }));
    let reply: unknown = { not_strategy: true };
    const learner = new SkillLearner(await temp(), local, store, () => 'claude.exe', async () => envelope(reply), new VideoWatcher(() => 'k', google as never));
    await learner.start(link, 'kk', async () => null); expect((await wait(learner)).error).toBe('NOT_STRATEGY');
    reply = answer; await learner.start(link, 'kk', async () => null); expect((await wait(learner)).draft).not.toBeNull();
    learner.discardDraft(); expect(learner.current().draft).toBeNull(); expect(store.list()).toEqual([]);
  });
  it('finds a YouTube link in a message', () => {
    expect(findYoutube('мынаны көр: https://www.youtube.com/watch?v=abcDEF12345&t=5s, брат')).toBe('https://www.youtube.com/watch?v=abcDEF12345&t=5s');
    expect(findYoutube('https://evil.example/youtu.be/abc сәлем')).toBeNull();
  });
});
