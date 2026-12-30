import { describe, expect, it } from 'vitest';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { frontMatter, parseLearned, SkillStore } from './skills.js';
import { crc32, zipStore } from './zip-store.js';
import { parseLearn, skillSlug } from '../shared/skills.js';
import { parseChartTarget, parseReply, validateAsk } from './ai-agent.js';

const body = '# Liquidity\n' + 'Swing highs and sweeps. '.repeat(20);

describe('strategy skills', () => {
  it('validates learn requests and YouTube links', () => {
    expect(parseLearn({ source: 'youtube', url: 'https://www.youtube.com/watch?v=abcDEF12345', language: 'kk' }).source).toBe('youtube');
    expect(parseLearn({ source: 'youtube', url: 'https://youtu.be/abcDEF12345', language: 'auto' }).source).toBe('youtube');
    expect(() => parseLearn({ source: 'youtube', url: 'https://evil.example/watch?v=abc', language: 'kk' })).toThrow('BAD_URL');
    expect(() => parseLearn({ source: 'file', language: 'de' })).toThrow('VALIDATION_ERROR');
  });
  it('makes Claude-compatible names and front matter', () => {
    expect(skillSlug('Liquidity Sweep Strategy!')).toBe('liquidity-sweep-strategy');
    expect(skillSlug('Ликвидность')).toMatch(/^strategy-/);
    expect(frontMatter('liq', 'Find <b>liquidity</b>\nsweeps')).toBe('---\nname: traderapp-liq\ndescription: "Find b liquidity /b sweeps"\n---\n\n');
  });
  it('parses the learned skill and rejects thin answers', () => {
    const learned = parseLearned(`ok {"title":"Liquidity sweep","slug":"liquidity-sweep","description":"Sweeps of equal highs","markdown":${JSON.stringify(body)}}`);
    expect(learned.slug).toBe('liquidity-sweep');
    expect(() => parseLearned('{"title":"x","description":"y","markdown":"short"}')).toThrow('FAILED');
  });
  it('stores, mirrors, budgets and removes skills', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'traderapp-skills-'));
    const store = new SkillStore(path.join(root, 'data'), path.join(root, 'claude-skills'));
    const saved = await store.add({ id: 'abc123xyz', slug: 'liq', title: 'Liquidity', description: 'd', source: 's', createdAt: 'now', enabled: true }, frontMatter('liq', 'd') + body);
    expect(existsSync(path.join(root, 'claude-skills', 'traderapp-liq', 'SKILL.md'))).toBe(true);
    expect(store.promptText()).toContain('### Liquidity');
    await store.toggle(saved.id, false);
    expect(store.promptText()).toBe('');
    const pack = store.packageOf(saved.id);
    expect(pack.fileName).toBe('traderapp-liq.skill');
    expect(pack.data.readUInt32LE(0)).toBe(0x04034b50);
    await store.remove(saved.id);
    expect(store.list()).toEqual([]);
    expect(existsSync(path.join(root, 'claude-skills', 'traderapp-liq'))).toBe(false);
    expect(readFileSync(path.join(root, 'data', 'skills', 'index.json'), 'utf8')).toContain('[]');
  });
  it('writes valid stored zips', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
    const zip = zipStore([{ name: 'a/SKILL.md', data: Buffer.from('hi') }]);
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
  });
});

describe('chart analysis', () => {
  it('accepts only safe chart targets', () => {
    expect(parseChartTarget({ symbol: 'xauusd', timeframe: 'H1' })).toEqual({ symbol: 'XAUUSD', timeframe: 'H1' });
    expect(parseChartTarget({ symbol: 'XAU USD', timeframe: 'H1' })).toBeNull();
    expect(parseChartTarget({ symbol: 'XAUUSD', timeframe: 'W1' })).toBeNull();
  });
  it('reads the analyze_chart action and requires a target for chart asks', () => {
    expect(parseReply('{"reply":"ok","actions":[{"type":"analyze_chart","symbol":"EURUSD","timeframe":"M15"}]}').actions)
      .toEqual([{ type: 'analyze_chart', symbol: 'EURUSD', timeframe: 'M15' }]);
    const base = { kind: 'chart', text: 'x', language: 'kk', history: [], context: '{}', today: '2026-12-23' };
    expect(() => validateAsk(base)).toThrow('VALIDATION_ERROR');
    expect(validateAsk({ ...base, chart: { symbol: 'XAUUSD', timeframe: 'H4' } }).chart).toEqual({ symbol: 'XAUUSD', timeframe: 'H4' });
  });
});
