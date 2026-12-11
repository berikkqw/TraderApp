import { describe, expect, it } from 'vitest';
import type { Candle } from '../../shared/charts.js';
import { completedHistory, mergeClosedCandles } from './closedCandles.js';

const bar = (time: number, close = 11): Candle => ({ time, open: 10, high: 15, low: 8, close, volume: 1 });
describe('completed candle feed for causal analysis', () => {
  it('excludes a forming bar and future bars from REST results at the request boundary', () => {
    const rows = [bar(0), bar(60), bar(120), bar(180)];
    expect(completedHistory(rows, 60, 120).map(row => row.time)).toEqual([0, 60]);
    expect(completedHistory(rows, 60, 119).map(row => row.time)).toEqual([0]);
    expect(completedHistory(rows, 60, 0)).toEqual([]);
  });
  it('deduplicates closes, retaining stable identity for repeated identical data', () => {
    const rows = [bar(0), bar(60)];
    expect(mergeClosedCandles(rows, [])).toBe(rows);
    expect(mergeClosedCandles(rows, [bar(60)])).toBe(rows);
    const next = mergeClosedCandles(rows, [bar(120)]);
    expect(next).not.toBe(rows); expect(next.map(row => row.time)).toEqual([0, 60, 120]);
    expect(rows).toHaveLength(2);
  });
  it('retains confirmed stream data when merging an earlier REST snapshot', () => {
    const history = completedHistory([bar(0), bar(60, 10)], 60, 70);
    const confirmedDuringRequest = bar(60, 14);
    const merged = mergeClosedCandles([confirmedDuringRequest], [...history, confirmedDuringRequest]);
    expect(merged).toEqual([bar(0), bar(60, 14)]);
  });
  it('recognizes corrected closed OHLC/volume even with unchanged timestamp/count', () => {
    const rows = [bar(0), bar(60)];
    const corrected = mergeClosedCandles(rows, [bar(60, 12)]);
    expect(corrected).not.toBe(rows); expect(corrected[1].close).toBe(12);
    expect(mergeClosedCandles(corrected, [{ ...bar(60, 12), volume: 2 }])).not.toBe(corrected);
  });
  it('sorts reconnection backfills and bounds retained history without inserting fake bars', () => {
    expect(mergeClosedCandles([bar(0), bar(180)], [bar(120), bar(300)], 3).map(row => row.time)).toEqual([120, 180, 300]);
  });
  it.each([0, -1, NaN, Infinity, 0.5])('rejects an invalid timeframe %s', interval => {
    expect(() => completedHistory([], interval, 120)).toThrow('VALIDATION_ERROR');
  });
  it.each([0, -1, NaN, 10001, 0.5])('rejects invalid history limit %s', limit => {
    expect(() => mergeClosedCandles([], [], limit)).toThrow('VALIDATION_ERROR');
  });
});
