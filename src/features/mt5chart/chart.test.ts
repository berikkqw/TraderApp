import { describe, expect, it } from 'vitest';
import { build, positionSize, regression, volumeProfile, type Bar, type Env } from './geometry';
import { defaultStyle, sanitizeDrawings, storedPoints, toolDefs, toolGroups } from './model';
import { iconIds } from './icons';
import { marksToDrawings } from './claudeMarks';
import { mergeCandles } from './useCandles';

const bars: Bar[] = Array.from({ length: 200 }, (_, i) => ({ time: 3600 * (i + 1), open: 100 + i * 0.1, close: 100.05 + i * 0.1, high: 101 + i * 0.1, low: 99 + i * 0.1, volume: 10 }));
const env: Env = { w: 800, h: 400, bars, interval: 3600, precision: 2, x: t => t / 900, y: p => 400 - (p - 90) * 8, price: y => 90 + (400 - y) / 8, time: x => x * 900, index: t => t / 3600 - 1, timeAt: i => (i + 1) * 3600, clock: String, bg: '#000000', ink: '#ffffff', up: '#00ff00', down: '#ff0000', words: { bars: 'b', target: 't', stop: 's', rr: 'r', qty: 'q' } };

describe('chart tools', () => {
  it('has a unique id, an icon and three names for every tool', () => {
    expect(toolGroups.flatMap(g => g.sections.flatMap(s => s.tools)).length).toBe(toolDefs.size);
    for (const t of toolDefs.values()) { expect(iconIds, t.id).toContain(t.id); expect(Object.values(t.name).every(Boolean)).toBe(true); }
  });
  it('draws every tool without broken numbers', () => {
    for (const t of toolDefs.values()) {
      const n = Math.max(storedPoints(t.id), t.clicks === 'multi' || t.clicks === 'free' ? 5 : 0);
      const points = Array.from({ length: n }, (_, i) => ({ time: 3600 * (20 + i * 15), price: 105 + [0, 6, -4, 9, -7, 3, 1][i % 7]! }));
      const prims = build({ tool: t.id, points, style: { ...defaultStyle(t.id), text: 'a', image: 'data:image/png;base64,AAAA' } }, env);
      expect(prims.length, t.id).toBeGreaterThan(0);
      expect(JSON.stringify(prims), t.id).not.toMatch(/NaN|Infinity|null/);
    }
  });
  it('survives all anchors on one spot', () => {
    for (const t of toolDefs.values()) expect(JSON.stringify(build({ tool: t.id, points: Array.from({ length: Math.max(2, storedPoints(t.id)) }, () => ({ time: 72000, price: 105 })), style: defaultStyle(t.id) }, env)), t.id).not.toMatch(/NaN|Infinity/);
  });
  it('computes position size, regression and volume profile', () => {
    expect(positionSize({ account: 10000, risk: 1 }, 2600, 2590)).toBe(10);
    expect(regression(bars, 3600, 3600 * 200)!.r).toBeCloseTo(1, 5);
    const v = volumeProfile(bars, 20)!; expect(v.total.reduce((a, b) => a + b, 0)).toBeCloseTo(2000, 3); expect(v.val).toBeLessThanOrEqual(v.poc); expect(v.vah).toBeGreaterThanOrEqual(v.poc);
  });
  it('drops damaged drawings and repairs styles', () => {
    const ok = { id: 'x', tool: 'trend', points: [{ time: 1, price: 1 }, { time: 2, price: 2 }], style: { color: 'red', width: 99 } };
    const list = sanitizeDrawings([ok, { ...ok, tool: 'nope' }, { ...ok, points: [{ time: 1, price: 1 }] }, null]);
    expect(list).toHaveLength(1); expect(list[0]!.style.width).toBe(6); expect(list[0]!.style.color).toMatch(/^#/);
  });
  it('turns Claude marks into drawings that survive saving', () => {
    const made = marksToDrawings([{ type: 'zone', from: 1, to: 2, high: 3, low: 1, label: 'z', tone: 'bull' }, { type: 'level', from: 1, price: 2, label: 'l', tone: 'liquidity' }, { type: 'line', from: 1, fromPrice: 1, to: 2, toPrice: 2, label: '', tone: 'neutral' }, { type: 'fib', from: 1, fromPrice: 1, to: 2, toPrice: 2, label: '', tone: 'neutral' }, { type: 'mark', time: 1, price: 1, label: 'm', tone: 'neutral' }, { type: 'path', points: [{ time: 1, price: 1 }, { time: 2, price: 2 }], label: '', tone: 'bear' }]);
    expect(sanitizeDrawings(JSON.parse(JSON.stringify(made)))).toEqual(made);
  });
  it('merges live candles into history', () => {
    const c = (time: number, close = 1) => ({ time, open: 1, high: 1, low: 1, close, volume: 1 });
    expect(mergeCandles([c(1), c(2), c(3)], [c(3, 9), c(4)]).map(v => [v.time, v.close])).toEqual([[1, 1], [2, 1], [3, 9], [4, 1]]);
    expect(mergeCandles([c(1)], [])).toHaveLength(1);
  });
});
