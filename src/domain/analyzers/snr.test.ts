import { describe, expect, it } from 'vitest';
import type { AnalysisLevel, AnalysisMarker, AnalyzerOptions, Candle } from '../strategyAnalyzer.js';
import { validateAnalysisResult } from '../analysisPrimitives.js';
import { snrAnalyzer } from './snr.js';

const epoch = Date.UTC(2026, 0, 5, 10) / 1000;
const defaults: AnalyzerOptions = { swingLeft: 1, swingRight: 1, minTouches: 2 };
function candles(rows: readonly (readonly [number, number, number, number])[]): Candle[] {
  return rows.map(([open, high, low, close], index) => ({ time: epoch + index * 60, open, high, low, close, volume: 100 }));
}
function bullish(): Candle[] {
  return candles([
    [8, 9, 7, 8], [8.5, 10, 8, 9], [8, 9, 7.5, 8],
    [8.5, 10, 8, 9], [8, 9, 7.7, 8], [9, 11.5, 8.3, 11],
    [11, 11.2, 9.9, 10.8], [10.8, 12, 9.95, 11.5],
  ]);
}
function mirror(values: readonly Candle[]): Candle[] {
  return values.map(candle => ({ ...candle, open: 30 - candle.open, high: 30 - candle.low, low: 30 - candle.high, close: 30 - candle.close }));
}
function levels(values: readonly Candle[], options: AnalyzerOptions = defaults): AnalysisLevel[] {
  return snrAnalyzer.analyze(values, options).overlays.filter((value): value is AnalysisLevel => value.type === 'level');
}
function markers(values: readonly Candle[], options: AnalyzerOptions = defaults): AnalysisMarker[] {
  return snrAnalyzer.analyze(values, options).overlays.filter((value): value is AnalysisMarker => value.type === 'marker');
}

describe('swing support / resistance analyzer', () => {
  it('has a stable registry identity and returns an empty neutral result', () => {
    expect(snrAnalyzer.id).toBe('snr');
    expect(snrAnalyzer.name).toBeTruthy();
    expect(snrAnalyzer.analyze([])).toEqual({ asOf: null, signals: [], overlays: [], score: 0, direction: 'neutral' });
  });

  it.each([1, 2])('needs a complete strict pivot window (%s supplied bars)', size => {
    const result = snrAnalyzer.analyze(bullish().slice(0, size), defaults);
    expect(result.signals).toEqual([]);
    expect(result.overlays).toEqual([]);
  });

  it('counts separate confirmed pivot touches and distinguishes provisional levels', () => {
    const first = levels(bullish().slice(0, 3));
    expect(first).toMatchObject([{ kind: 'resistance', price: 10, touches: 1, active: false, detectedIndex: 2, detectedAt: epoch + 120, fromTime: epoch + 60 }]);
    const resistance = levels(bullish().slice(0, 5)).find(level => level.kind === 'resistance');
    expect(resistance).toMatchObject({ price: 10, touches: 2, active: true, detectedIndex: 2 });
  });

  it('does not count repeated ordinary candles or adjacent equal highs as pivot touches', () => {
    const flat = candles([[8, 10, 7, 9], [9, 10, 7, 9], [9, 10, 7, 9], [9, 10, 7, 9]]);
    expect(levels(flat)).toEqual([]);
    const base = bullish().slice(0, 3);
    const drifting = candles([[8, 9.1, 7.6, 8.1], [8.1, 9.2, 7.7, 8.2], [8.2, 9.3, 7.8, 8.3]])
      .map((candle, index) => ({ ...candle, time: epoch + (index + 3) * 60 }));
    expect(levels([...base, ...drifting]).find(level => level.price === 10)?.touches).toBe(1);
  });

  it.each([
    { name: 'bullish', values: bullish, direction: 'buy', bias: 'bullish', entry: 11, stopLoss: 8.3, tp: 16.4 },
    { name: 'bearish', values: () => mirror(bullish()), direction: 'sell', bias: 'bearish', entry: 19, stopLoss: 21.7, tp: 13.6 },
  ])('detects a $name close breakout with executable risk geometry', ({ values, direction, bias, entry, stopLoss, tp }) => {
    const result = snrAnalyzer.analyze(values().slice(0, 6), defaults);
    expect(result.signals).toHaveLength(1);
    const signal = result.signals[0];
    expect(signal).toMatchObject({ analyzerId: 'snr', kind: 'breakout', direction, barIndex: 5, time: epoch + 300, entry });
    expect(signal.stopLoss).toBeCloseTo(stopLoss);
    expect(signal.takeProfit).toBeCloseTo(tp);
    expect(signal.reason).toContain('2 confirmed pivot touches');
    expect(result.direction).toBe(bias);
    expect(result.score).toBe(signal.score);
  });

  it.each([false, true])('emits a later retest once, preserving breakout markers (mirror=%s)', inverted => {
    const values = inverted ? mirror(bullish()) : bullish();
    const breakout = snrAnalyzer.analyze(values.slice(0, 6), defaults);
    expect(breakout.signals.map(signal => signal.kind)).toEqual(['breakout']);
    const result = snrAnalyzer.analyze(values.slice(0, 7), defaults);
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0]).toMatchObject({ kind: 'retest', direction: inverted ? 'sell' : 'buy', barIndex: 6 });
    expect(markers(values.slice(0, 7)).map(marker => [marker.kind, marker.detectedIndex])).toEqual([['breakout', 5], ['retest', 6]]);
    expect(snrAnalyzer.analyze(values, defaults).signals).toEqual([]);
  });

  it('requires the wick to reach the level for a retest', () => {
    const values = bullish().slice(0, 7);
    values[6] = { ...values[6], low: 10.1 };
    expect(snrAnalyzer.analyze(values, defaults).signals).toEqual([]);
    expect(snrAnalyzer.analyze(values, { ...defaults, levelTolerance: 0.11 }).signals[0]?.kind).toBe('retest');
  });

  it.each([false, true])('rejects wick-only and exact-boundary breaks (mirror=%s)', inverted => {
    const values = bullish().slice(0, 6);
    for (const close of [9.9, 10]) {
      values[5] = { ...values[5], close };
      const result = snrAnalyzer.analyze(inverted ? mirror(values) : values, defaults);
      expect(result.signals).toEqual([]);
      expect(result.direction).toBe('neutral');
    }
  });

  it('applies the breakout buffer strictly and calculates stops with their own buffer', () => {
    const values = bullish().slice(0, 6);
    expect(snrAnalyzer.analyze(values, { ...defaults, breakoutBuffer: 1 }).signals).toEqual([]);
    const signal = snrAnalyzer.analyze(values, { ...defaults, breakoutBuffer: 0.9, stopBuffer: 0.2, rr: 3 }).signals[0];
    expect(signal?.stopLoss).toBeCloseTo(8.1);
    expect(signal?.takeProfit).toBeCloseTo(19.7);
  });

  it('places a gap-breakout stop outside the level instead of above a buy entry', () => {
    const values = bullish().slice(0, 6);
    values[5] = { ...values[5], open: 10.6, low: 10.5 };
    const signal = snrAnalyzer.analyze(values, { ...defaults, levelTolerance: 0.1, stopBuffer: 0.1 }).signals[0];
    expect(signal.stopLoss).toBeCloseTo(9.8);
    expect(signal.takeProfit).toBeCloseTo(13.4);
  });

  it.each([false, true])('cancels a failed retest, then allows a fresh crossing (mirror=%s)', inverted => {
    const values = bullish().slice(0, 7);
    values[6] = { ...values[6], close: 10, low: 9.8 };
    const failed = snrAnalyzer.analyze(inverted ? mirror(values) : values, defaults);
    expect(failed.signals).toEqual([]);
    expect(failed.direction).toBe('neutral');
    values.push({ time: epoch + 420, open: 10, high: 11.1, low: 9.9, close: 11, volume: 100 });
    const again = snrAnalyzer.analyze(inverted ? mirror(values) : values, defaults);
    expect(again.signals[0]?.kind).toBe('breakout');
    expect(again.signals[0]?.barIndex).toBe(7);
    expect(again.signals[0]?.id).not.toBe(snrAnalyzer.analyze((inverted ? mirror(values) : values).slice(0, 6), defaults).signals[0]?.id);
  });

  it('does not replay a previous breakout on subsequent candles', () => {
    const values = bullish().slice(0, 6);
    values.push({ time: epoch + 360, open: 11, high: 12, low: 10.5, close: 11.5, volume: 100 });
    const result = snrAnalyzer.analyze(values, defaults);
    expect(result.signals).toEqual([]);
    expect(result.direction).toBe('bullish');
    expect(markers(values)).toHaveLength(1);
  });

  it('keeps cluster anchors fixed instead of merging through a shifting centroid', () => {
    const values = candles([
      [8, 9, 7, 8], [9, 10, 8, 9], [8, 9, 7, 8], [9, 10.15, 8, 9],
      [8, 9, 7, 8], [9, 10.25, 8, 9], [8, 9, 7, 8],
    ]);
    const resistance = levels(values, { ...defaults, levelTolerance: 0.2 }).filter(level => level.kind === 'resistance');
    expect(resistance.map(level => [level.price, level.touches])).toEqual([[10, 2], [10.25, 1]]);
  });

  it('clusters to the nearest existing anchor when tolerance intervals overlap', () => {
    const values = candles([
      [8, 9, 7, 8], [9, 10, 8, 9], [8, 9, 7, 8], [9, 10.4, 8, 9],
      [8, 9, 7, 8], [9, 10.25, 8, 9], [8, 9, 7, 8],
    ]);
    const resistance = levels(values, { ...defaults, levelTolerance: 0.3 }).filter(level => level.kind === 'resistance');
    expect(resistance.map(level => [level.price, level.touches])).toEqual([[10, 1], [10.4, 2]]);
  });

  it('breaks equal-distance clustering ties using the earliest confirmed anchor', () => {
    const values = candles([
      [8, 9, 7, 8], [9, 10, 8, 9], [8, 9, 7, 8], [9, 12, 8, 9],
      [8, 9, 7, 8], [9, 11, 8, 9], [8, 9, 7, 8],
    ]);
    const resistance = levels(values, { ...defaults, levelTolerance: 1.1 }).filter(level => level.kind === 'resistance');
    expect(resistance.map(level => [level.price, level.touches])).toEqual([[10, 2], [12, 1]]);
  });

  it('keeps simultaneous breakout IDs distinct when a candle crosses several levels', () => {
    const values = candles([
      [8, 9, 7, 8], [9, 10, 8, 9], [8, 9, 7, 8],
      [9, 11, 8, 9], [8, 9, 7, 8], [8, 12, 7.5, 11.5],
    ]);
    const result = snrAnalyzer.analyze(values, { ...defaults, minTouches: 1 });
    expect(result.signals).toHaveLength(2);
    expect(new Set(result.signals.map(signal => signal.id)).size).toBe(2);
    expect(validateAnalysisResult(result, values, snrAnalyzer.id)).toEqual(result);
  });

  it('keeps high-pivot and low-pivot clusters distinct even with wide tolerance', () => {
    const result = levels(bullish().slice(0, 5), { ...defaults, levelTolerance: 3 });
    expect(result.some(level => level.kind === 'resistance')).toBe(true);
    expect(result.some(level => level.kind === 'support')).toBe(true);
    expect(new Set(result.map(level => level.id)).size).toBe(result.length);
  });

  it('waits the configured right-hand confirmation delay before exposing a pivot', () => {
    const values = candles([[8, 9, 7, 8], [9, 10, 8, 9], [8, 9, 7, 8], [8, 8.8, 7.5, 8.2], [9, 12, 8.5, 11]]);
    const options = { ...defaults, swingRight: 2, minTouches: 1 };
    expect(levels(values.slice(0, 3), options)).toEqual([]);
    expect(levels(values.slice(0, 4), options)[0]).toMatchObject({ fromTime: epoch + 60, detectedIndex: 3, detectedAt: epoch + 180 });
    expect(snrAnalyzer.analyze(values, options).signals[0]).toMatchObject({ kind: 'breakout', barIndex: 4 });
  });

  it('uses two bars on each side of a pivot by default', () => {
    const values = candles([[7, 8, 6, 7], [8, 9, 7, 8], [9, 10, 8, 9], [8, 9, 7, 8], [7, 8, 6, 7]]);
    expect(levels(values.slice(0, 4), { minTouches: 1 })).toEqual([]);
    expect(levels(values, { minTouches: 1 })[0]).toMatchObject({ price: 10, fromTime: epoch + 120, detectedIndex: 4, active: true });
  });

  it('does not invent a crossing when the second touch is only confirmed on that bar', () => {
    const values = candles([
      [8.5, 9, 8, 8.5], [9, 9.5, 8.8, 9], [9, 9.2, 8.7, 9],
      [9.1, 10, 9, 9.4], [9.4, 9.9, 9.2, 9.8], [9.8, 10.3, 9.7, 10.1],
    ]);
    const options = { ...defaults, levelTolerance: 0.5 };
    expect(levels(values.slice(0, 5), options).find(level => level.kind === 'resistance')).toMatchObject({ price: 9.5, touches: 2, active: true });
    expect(snrAnalyzer.analyze(values.slice(0, 5), options).signals).toEqual([]);
    expect(snrAnalyzer.analyze(values, options).signals).toEqual([]);
    expect(markers(values, options)).toEqual([]);
  });

  it('honors the minimum touch count', () => {
    expect(snrAnalyzer.analyze(bullish().slice(0, 6), { ...defaults, minTouches: 3 }).signals).toEqual([]);
    expect(levels(bullish().slice(0, 6), { ...defaults, minTouches: 3 }).find(level => level.price === 10)?.active).toBe(false);
  });

  it('does not fabricate a signal when the buffered stop becomes nonpositive', () => {
    expect(snrAnalyzer.analyze(bullish().slice(0, 6), { ...defaults, stopBuffer: 100 }).signals).toEqual([]);
  });

  it('only emits during enabled configured sessions when the optional gate is set', () => {
    const sessionOptions: AnalyzerOptions = {
      ...defaults, requireKillzone: true,
      sessions: {
        utcOffsetMinutes: 0,
        asia: { enabled: false, startMinute: 0, endMinute: 540 },
        london: { enabled: true, startMinute: 600, endMinute: 605 },
        newYork: { enabled: false, startMinute: 780, endMinute: 1320 },
      },
    };
    expect(snrAnalyzer.analyze(bullish().slice(0, 6), sessionOptions).signals).toEqual([]);
    expect(markers(bullish().slice(0, 6), sessionOptions)).toHaveLength(1);
    sessionOptions.sessions!.london.endMinute = 606;
    expect(snrAnalyzer.analyze(bullish().slice(0, 6), sessionOptions).signals).toHaveLength(1);
    sessionOptions.sessions!.london.enabled = false;
    expect(snrAnalyzer.analyze(bullish().slice(0, 6), sessionOptions).signals).toEqual([]);
  });

  it('produces deterministic stable IDs, a bounded heuristic score, and no duplicates', () => {
    const values = bullish();
    const first = snrAnalyzer.analyze(values, defaults);
    expect(snrAnalyzer.analyze(values, defaults)).toEqual(first);
    expect(new Set(first.overlays.map(overlay => overlay.id)).size).toBe(first.overlays.length);
    expect(first.score).toBeGreaterThanOrEqual(0);
    expect(first.score).toBeLessThanOrEqual(100);
  });

  it('does not mutate frozen candle or settings input', () => {
    const values = Object.freeze(bullish().map(value => Object.freeze(value)));
    const options = Object.freeze({ ...defaults });
    const before = JSON.stringify(values);
    expect(() => snrAnalyzer.analyze(values, options)).not.toThrow();
    expect(JSON.stringify(values)).toBe(before);
  });

  it.each([false, true])('preserves the causal marker history when future candles are appended (mirror=%s)', inverted => {
    const values = inverted ? mirror(bullish()) : bullish();
    const fullMarkers = markers(values);
    for (let length = 1; length <= values.length; length++) {
      const prefix = values.slice(0, length);
      const result = snrAnalyzer.analyze(prefix, defaults);
      expect(validateAnalysisResult(result, prefix, snrAnalyzer.id)).toEqual(result);
      expect(markers(prefix)).toEqual(fullMarkers.filter(marker => marker.detectedIndex < length));
      for (const overlay of result.overlays) {
        expect(overlay.detectedIndex).toBeLessThan(length);
        expect(overlay.detectedAt).toBe(values[overlay.detectedIndex].time);
      }
      for (const signal of result.signals) {
        expect(signal.barIndex).toBe(length - 1);
        expect(signal.time).toBe(prefix[length - 1].time);
        expect(signal.entry).toBe(prefix[length - 1].close);
        expect(fullMarkers.some(marker => marker.id === signal.id)).toBe(true);
      }
    }
  });
});
