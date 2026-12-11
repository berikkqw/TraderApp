import { describe, expect, it } from 'vitest';
import type { Candle } from '../../shared/charts.js';
import { defaultSessionSettings } from '../../shared/archive.js';
import { emptyAnalysis, findConfirmedSwings, makeSignal, MAX_ANALYSIS_CANDLES, resolveAnalyzerOptions, snapshotAnalyzerOptions, snapshotCandles, validateAnalysisResult, validateCandles } from './analysisPrimitives.js';
import type { AnalysisResult, AnalyzerOptions } from './strategyAnalyzer.js';

const bar = (time = 1000, overrides: Partial<Candle> = {}): Candle => ({ time, open: 10, high: 12, low: 8, close: 11, volume: 1, ...overrides });
const candles = [bar()];
function result(): AnalysisResult {
  return { asOf: 1000, score: 70, direction: 'bullish', signals: [makeSignal({ analyzerId: 'test', kind: 'breakout', direction: 'buy', barIndex: 0, candles, stopLoss: 9, rr: 2, score: 70, reason: 'Confirmed close' })!],
    overlays: [{ id: 'level', kind: 'resistance', type: 'level', label: 'R', price: 10, fromTime: 1000, toTime: 1000, detectedIndex: 0, detectedAt: 1000, touches: 2, active: true }] };
}

describe('closed-candle validation', () => {
  it('accepts empty data, zero volume and irregular chronological gaps without filling them', () => {
    expect(() => validateCandles([])).not.toThrow();
    expect(() => validateCandles([bar(0, { volume: 0 }), bar(1), bar(10000)])).not.toThrow();
    expect(emptyAnalysis([])).toEqual({ asOf: null, signals: [], overlays: [], score: 0, direction: 'neutral' });
  });
  it.each([
    { time: NaN }, { time: 1.2 }, { time: -1 }, { time: 4_133_980_800 },
    { open: 0 }, { high: Infinity }, { low: -1 }, { close: NaN }, { volume: -1 }, { volume: Infinity },
    { high: 10 }, { low: 11 }, { open: 13 }, { close: 7 },
  ])('rejects invalid candle %j', patch => expect(() => validateCandles([bar(1000, patch)])).toThrow('VALIDATION_ERROR'));
  it('rejects duplicate/reversed timestamps and excessive input', () => {
    expect(() => validateCandles([bar(), bar()])).toThrow('VALIDATION_ERROR');
    expect(() => validateCandles([bar(2), bar(1)])).toThrow('VALIDATION_ERROR');
    expect(() => validateCandles(Array.from({ length: MAX_ANALYSIS_CANDLES + 1 }, (_, index) => bar(index)))).toThrow('VALIDATION_ERROR');
    expect(() => validateCandles(null as unknown as Candle[])).toThrow('VALIDATION_ERROR');
  });
  it('snapshots only the known candle fields and freezes every bar', () => {
    const source = [bar()]; const snapshot = snapshotCandles(source);
    expect(snapshot).toEqual(source); expect(snapshot).not.toBe(source); expect(snapshot[0]).not.toBe(source[0]);
    expect(Object.isFrozen(snapshot)).toBe(true); expect(Object.isFrozen(snapshot[0])).toBe(true);
    source[0].close = 10; expect(snapshot[0].close).toBe(11);
  });
});

describe('analyzer option validation', () => {
  it('resolves documented defaults without sharing mutable session settings', () => {
    const options = resolveAnalyzerOptions();
    expect(options).toMatchObject({ rr: 2, swingLeft: 2, swingRight: 2, minTouches: 2, levelTolerance: 0, minGap: 0, orderBlockLookback: 20, rangeLookback: 100, requireKillzone: false });
    options.sessions.asia.startMinute = 1;
    expect(resolveAnalyzerOptions().sessions.asia.startMinute).toBe(defaultSessionSettings.asia.startMinute);
  });
  it.each([
    { rr: 0 }, { rr: 101 }, { rr: NaN }, { rr: null }, { swingLeft: 0 }, { swingRight: 51 }, { swingRight: 1.5 },
    { minTouches: -1 }, { levelTolerance: -1 }, { stopBuffer: Infinity }, { minGap: '1' },
    { breakoutBuffer: -1 }, { orderBlockLookback: 0 }, { rangeLookback: 1 }, { rangeLookback: 5001 },
    { requireKillzone: 1 }, { unsupported: true }, { sessions: {} },
  ])('rejects invalid options %j', options => expect(() => resolveAnalyzerOptions(options as AnalyzerOptions)).toThrow('VALIDATION_ERROR'));
  it('preserves omitted analyzer-specific options and deep-freezes supplied sessions', () => {
    expect(snapshotAnalyzerOptions()).toEqual({});
    expect(snapshotAnalyzerOptions({ rr: 3, requireKillzone: undefined })).toEqual({ rr: 3 });
    const source = structuredClone(defaultSessionSettings);
    const snapshot = snapshotAnalyzerOptions({ sessions: source, requireKillzone: true });
    expect(Object.isFrozen(snapshot)).toBe(true); expect(Object.isFrozen(snapshot.sessions!.asia)).toBe(true);
    source.asia.startMinute = 1; expect(snapshot.sessions!.asia.startMinute).toBe(defaultSessionSettings.asia.startMinute);
  });
});

describe('confirmed swings and signal geometry', () => {
  it('waits for the exact right-hand confirmation and anchors the earlier extreme', () => {
    const source = [bar(1), bar(2, { high: 15 }), bar(3), bar(4)];
    expect(findConfirmedSwings(source.slice(0, 3), 1, 2)).toEqual([]);
    expect(findConfirmedSwings(source, 1, 2)).toEqual([{ kind: 'high', index: 1, time: 2, price: 15, confirmedIndex: 3, confirmedAt: 4 }]);
  });
  it('rejects plateaus and can confirm both extrema of a wide outside bar', () => {
    expect(findConfirmedSwings([bar(1), bar(2), bar(3)], 1, 1)).toEqual([]);
    expect(findConfirmedSwings([bar(1), bar(2, { high: 15, low: 5 }), bar(3)], 1, 1).map(swing => swing.kind)).toEqual(['high', 'low']);
  });
  it('constructs symmetric reference-close targets using configured R:R', () => {
    const base = { analyzerId: 'test', kind: 'break', barIndex: 0, candles, rr: 3, score: 50, reason: 'Test' };
    expect(makeSignal({ ...base, direction: 'buy', stopLoss: 9 })).toMatchObject({ entry: 11, stopLoss: 9, takeProfit: 17 });
    expect(makeSignal({ ...base, direction: 'sell', stopLoss: 13 })).toMatchObject({ entry: 11, stopLoss: 13, takeProfit: 5 });
    for (const stopLoss of [11, 12, NaN, 0]) expect(makeSignal({ ...base, direction: 'buy', stopLoss })).toBeNull();
    expect(makeSignal({ ...base, direction: 'sell', stopLoss: 20 })).toBeNull();
    expect(makeSignal({ ...base, direction: 'buy', stopLoss: 1, rr: Number.MAX_VALUE })).toBeNull();
  });
});

describe('plugin output boundary', () => {
  it('copies valid results so later plugin mutation cannot rewrite recorded signals or overlays', () => {
    const source = result(); const copy = validateAnalysisResult(source, candles, 'test');
    expect(copy).toEqual(source); source.signals[0].entry = 99; source.overlays[0].label = 'changed';
    expect(copy.signals[0].entry).toBe(11); expect(copy.overlays[0].label).toBe('R');
    expect(validateAnalysisResult(emptyAnalysis([]), [], 'test')).toEqual(emptyAnalysis([]));
  });
  it.each(['asOf', 'score', 'direction', 'signals', 'overlays'])('rejects a missing result field %s', field => {
    const source = result() as unknown as Record<string, unknown>; delete source[field];
    expect(() => validateAnalysisResult(source, candles, 'test')).toThrow('VALIDATION_ERROR');
  });
  it.each([
    { barIndex: 1 }, { time: 999 }, { entry: 10.9 }, { analyzerId: 'other' }, { score: 101 },
    { direction: 'long' }, { stopLoss: 11 }, { takeProfit: 9 }, { entry: Infinity }, { id: '' },
  ])('rejects malformed or backdated signal %j', patch => {
    const source = result(); Object.assign(source.signals[0], patch);
    expect(() => validateAnalysisResult(source, candles, 'test')).toThrow('VALIDATION_ERROR');
  });
  it('rejects duplicate IDs within a response, future detection and invalid zones', () => {
    const duplicate = result(); duplicate.signals.push({ ...duplicate.signals[0] });
    expect(() => validateAnalysisResult(duplicate, candles, 'test')).toThrow('VALIDATION_ERROR');
    for (const patch of [{ detectedIndex: 1 }, { detectedAt: 1001 }, { fromTime: 999 }, { toTime: 1001 }, { touches: 1.5 }, { active: 'yes' }]) {
      const source = result(); Object.assign(source.overlays[0], patch);
      expect(() => validateAnalysisResult(source, candles, 'test')).toThrow('VALIDATION_ERROR');
    }
    const source = result(); source.overlays = [{ id: 'zone', type: 'zone', kind: 'range', label: 'Range', low: 10, high: 10, fromTime: 1000, toTime: 1000, detectedIndex: 0, detectedAt: 1000, active: true }];
    expect(() => validateAnalysisResult(source, candles, 'test')).toThrow('VALIDATION_ERROR');
  });
  it('rejects a level or zone first detected before its anchor was observable', () => {
    const data = [bar(1000), bar(1060)];
    for (const overlay of [
      { id: 'level', type: 'level', kind: 'test', label: 'Level', price: 10, touches: 1 },
      { id: 'zone', type: 'zone', kind: 'test', label: 'Zone', low: 9, high: 10 },
    ]) {
      const shape = { ...overlay, active: true, fromTime: 1060, toTime: 1060, detectedIndex: 0, detectedAt: 1000 };
      expect(() => validateAnalysisResult({ ...emptyAnalysis(data), overlays: [shape] }, data, 'test')).toThrow('VALIDATION_ERROR');
      expect(() => validateAnalysisResult({ ...emptyAnalysis(data), overlays: [{ ...shape, fromTime: 1000 }] }, data, 'test')).not.toThrow();
    }
  });
});
