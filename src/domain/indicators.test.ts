import { describe, expect, it } from 'vitest';
import { bollinger, ema, sma, vwap } from './indicators';

const candles = [1, 2, 3, 4, 5, 6].map((close, i) => ({ time: i * 60, open: close, high: close + 1, low: close - 1, close, volume: 10 }));

describe('chart indicators', () => {
  it('computes moving averages', () => {
    expect(sma(candles, 3).map(p => p.value)).toEqual([2, 3, 4, 5]);
    const e = ema(candles, 3);
    expect(e[0]!.value).toBe(2);
    expect(e[1]!.value).toBeCloseTo(3);
  });
  it('computes Bollinger bands around the mean', () => {
    const b = bollinger(candles, 3, 2);
    expect(b.middle[0]!.value).toBe(2);
    expect(b.upper[0]!.value).toBeGreaterThan(2);
    expect(b.lower[0]!.value).toBeLessThan(2);
  });
  it('restarts VWAP each day', () => {
    expect(vwap(candles)[0]!.value).toBe(1);
    expect(vwap(candles).length).toBe(6);
  });
});
