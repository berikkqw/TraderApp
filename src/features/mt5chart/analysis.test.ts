import { describe, expect, it } from 'vitest';
import { averageRange, findLevels, readTrend, riskReward, swings } from './analysis';
const path = (points: number[], step = 6) => { const out: number[] = []; points.forEach((p, i) => { const next = points[i + 1]; if (next === undefined) { out.push(p); return; } for (let k = 0; k < step; k++) out.push(p + (next - p) * k / step); }); return out.map((m, i) => ({ time: i * 3600, open: m, close: m, high: m + 0.5, low: m - 0.5, volume: 1 })); };
describe('chart facts', () => {
  it('reads the trend from the last two highs and lows', () => {
    expect(readTrend(path([10, 20, 15, 28, 22, 35]))?.trend).toBe('up');
    expect(readTrend(path([40, 30, 36, 22, 28, 15]))?.trend).toBe('down');
    expect(readTrend(path([20, 30, 20.2, 29, 21, 26]))?.trend).toBe('flat');
    expect(readTrend(path([10, 20]))).toBeNull();
  });
  it('ignores the candle that is still forming', () => { const c = path([10, 20, 10]); expect(swings([...c.slice(0, 11), { ...c[11]!, high: 99 }]).some(s => s.price === 99)).toBe(false); });
  it('finds prices that turned the market more than once', () => {
    const c = path([15, 20, 10, 20.1, 10.1, 20, 15]), levels = findLevels(c);
    expect(levels.map(l => Math.round(l.price))).toEqual([21, 10]); expect(levels.every(l => l.touches > 1)).toBe(true);
    expect(findLevels([])).toEqual([]); expect(averageRange(c)).toBeCloseTo(1);
  });
  it('compares profit with loss', () => { expect(riskReward(100, 106, 98)).toBe(3); expect(riskReward(1, 2, 1)).toBeNull(); });
});
