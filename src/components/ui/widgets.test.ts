import { describe, expect, it } from 'vitest';
import { sampleSparkline } from './widgets';

describe('bounded account-history sparklines', () => {
  it('keeps small series unchanged and rejects nonfinite values without inventing points', () => {
    expect(sampleSparkline([2, NaN, 4, Infinity, -5])).toEqual([{ index: 0, value: 2 }, { index: 2, value: 4 }, { index: 4, value: -5 }]);
    expect(sampleSparkline([])).toEqual([]);
  });
  it('handles very large histories while preserving endpoints and interior extrema', () => {
    const history = Array.from({ length: 300_000 }, (_, index) => index % 10);
    history[13_847] = -800; history[207_563] = 900;
    const sampled = sampleSparkline(history);
    expect(sampled.length).toBeLessThanOrEqual(120);
    expect(sampled[0]).toEqual({ index: 0, value: 0 });
    expect(sampled.at(-1)).toEqual({ index: 299_999, value: 9 });
    expect(sampled).toContainEqual({ index: 13_847, value: -800 });
    expect(sampled).toContainEqual({ index: 207_563, value: 900 });
    expect(sampled.every((item, index) => index === 0 || sampled[index - 1].index < item.index)).toBe(true);
  });
});
