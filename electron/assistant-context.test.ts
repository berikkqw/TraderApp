import { describe, expect, it } from 'vitest';
import { boundedAssistantContext } from './assistant-context.js';
import { assistantOutput } from './assistant.js';

describe('local assistant context and complete answers', () => {
  it('retains valid JSON and discloses omissions for large workspaces', () => {
    const value = boundedAssistantContext({ today: '2026-10-21', workspace: { notes: 'x'.repeat(30000) }, watches: Array.from({ length: 40 }, (_, i) => ({ symbol: `BTC${i}`, details: 'x'.repeat(1000) })) });
    expect(value.length).toBeLessThanOrEqual(6500);
    const parsed = JSON.parse(value);
    expect(parsed.today).toBe('2026-10-21');
    expect(parsed.watches.length).toBeGreaterThan(0);
    expect(parsed.omitted).toEqual(['workspace', 'watches']);
  });
  it('never presents token-limited answers or reasoning tags as final answers', () => {
    const payload = { done: true, message: { role: 'assistant', content: 'Short answer.' } };
    expect(assistantOutput(payload, 'ollama')).toBe('Short answer.');
    expect(() => assistantOutput({ ...payload, done_reason: 'length' }, 'ollama')).toThrow('INVALID_RESPONSE');
    expect(() => assistantOutput({ ...payload, message: { ...payload.message, content: '<think>internal text' } }, 'ollama')).toThrow('INVALID_RESPONSE');
  });
});
