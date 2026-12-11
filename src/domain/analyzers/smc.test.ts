import { describe, expect, it } from 'vitest';
import type { SessionSettings } from '../../../shared/archive.js';
import type { AnalysisLevel, AnalysisMarker, AnalysisResult, AnalysisZone, AnalyzerOptions, Candle } from '../strategyAnalyzer.js';
import { ictAnalyzer, smcAnalyzer } from './smc.js';
import { validateAnalysisResult } from '../analysisPrimitives.js';

const start = Date.parse('2026-01-05T09:00:00Z') / 1000;
type Bar = readonly [high: number, low: number, open?: number, close?: number];
function bars(input: readonly Bar[], time = start): Candle[] {
  return input.map(([high, low, open = (high + low) / 2, close = open], index) => ({ time: time + index * 60, high, low, open, close, volume: 1 }));
}
function mirror(input: readonly Candle[]): Candle[] {
  return input.map(candle => ({ ...candle, high: 30 - candle.low, low: 30 - candle.high, open: 30 - candle.open, close: 30 - candle.close }));
}
const off: SessionSettings = {
  utcOffsetMinutes: 0,
  asia: { enabled: false, startMinute: 0, endMinute: 480 },
  london: { enabled: false, startMinute: 540, endMinute: 600 },
  newYork: { enabled: false, startMinute: 780, endMinute: 1020 },
};
const london: SessionSettings = { ...off, london: { ...off.london, enabled: true } };
const options: AnalyzerOptions = { swingLeft: 1, swingRight: 1, sessions: off };
const breakout = bars([[10, 8, 9, 9], [12, 9, 10, 11], [11, 7, 10, 8], [11.5, 8, 9, 10], [14, 10, 10, 13]]);
const equalHighs = bars([[9, 6], [10, 7], [9, 6], [10, 7], [9, 6]]);
const fvg = bars([[10, 8, 9, 9], [13, 9, 9, 12], [15, 12, 12, 14]]);
function markers(result: AnalysisResult, kind?: string): AnalysisMarker[] {
  return result.overlays.filter((item): item is AnalysisMarker => item.type === 'marker' && (!kind || item.kind === kind));
}
function zones(result: AnalysisResult, kind?: string): AnalysisZone[] {
  return result.overlays.filter((item): item is AnalysisZone => item.type === 'zone' && (!kind || item.kind === kind));
}
function levels(result: AnalysisResult, kind?: string): AnalysisLevel[] {
  return result.overlays.filter((item): item is AnalysisLevel => item.type === 'level' && (!kind || item.kind === kind));
}

describe('SMC/ICT confirmed market structure', () => {
  it('returns the empty result for an empty candle prefix', () => {
    expect(smcAnalyzer.analyze([], options)).toEqual({ asOf: null, signals: [], overlays: [], score: 0, direction: 'neutral' });
  });

  it('does not invent swings or trades with a single bar', () => {
    const result = smcAnalyzer.analyze(breakout.slice(0, 1), options);
    expect(result.signals).toEqual([]);
    expect(markers(result)).toEqual([]);
    expect(result.direction).toBe('neutral');
  });

  it('classifies confirmed HH, HL, LH and LL pivots', () => {
    const data = bars([[10, 8], [12, 9], [10, 7], [13, 10], [11, 8], [12, 9], [10, 6], [11, 8]]);
    const result = smcAnalyzer.analyze(data, options);
    expect(markers(result).filter(item => item.kind.startsWith('structure_')).map(item => item.label)).toEqual(['H', 'L', 'HH', 'HL', 'LH', 'LL']);
    expect(markers(result, 'structure_hh')[0]).toMatchObject({ time: data[3].time, detectedIndex: 4, detectedAt: data[4].time, direction: 'bullish' });
    expect(markers(result, 'structure_ll')[0]).toMatchObject({ time: data[6].time, detectedIndex: 7, direction: 'bearish' });
  });

  it('delays pivot information until the required right bars close', () => {
    const data = bars([[10, 8], [12, 9], [11, 8], [10, 7]]);
    expect(markers(smcAnalyzer.analyze(data.slice(0, 3), { ...options, swingRight: 2 }))).toEqual([]);
    expect(markers(smcAnalyzer.analyze(data, { ...options, swingRight: 2 }), 'structure_h')[0]).toMatchObject({ time: data[1].time, detectedIndex: 3, detectedAt: data[3].time });
  });

  it('does not label flat high plateaus as strict pivots', () => {
    const data = bars([[9, 5], [10, 6], [10, 6], [9, 5]]);
    expect(markers(smcAnalyzer.analyze(data, options)).filter(item => item.kind === 'structure_h')).toHaveLength(0);
  });

  it('emits bullish BOS only when a close breaks a previously confirmed high', () => {
    expect(smcAnalyzer.analyze(breakout.slice(0, -1), options).signals).toEqual([]);
    const result = smcAnalyzer.analyze(breakout, options);
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0]).toMatchObject({ analyzerId: 'smc', kind: 'bos', direction: 'buy', barIndex: 4, time: breakout[4].time, entry: 13, stopLoss: 7, takeProfit: 25 });
    expect(markers(result, 'bos')[0]).toMatchObject({ price: 12, detectedIndex: 4, direction: 'bullish' });
    expect(result.direction).toBe('bullish');
  });

  it('emits the mirrored bearish BOS with a geometric stop and target', () => {
    const result = smcAnalyzer.analyze(mirror(breakout), options);
    expect(result.signals[0]).toMatchObject({ kind: 'bos', direction: 'sell', entry: 17, stopLoss: 23, takeProfit: 5 });
    expect(result.direction).toBe('bearish');
  });

  it('requires a close beyond the level, not a wick or equality', () => {
    for (const close of [11, 12]) {
      const data = breakout.map((item, i) => i === 4 ? { ...item, close } : item);
      expect(smcAnalyzer.analyze(data, options).signals).toEqual([]);
    }
  });

  it('honors a strict breakout buffer', () => {
    expect(smcAnalyzer.analyze(breakout, { ...options, breakoutBuffer: 1 }).signals).toEqual([]);
    expect(smcAnalyzer.analyze(breakout, { ...options, breakoutBuffer: 0.9 }).signals[0].kind).toBe('bos');
  });

  it('honors RR and absolute stop buffer', () => {
    const signal = smcAnalyzer.analyze(breakout, { ...options, rr: 1.5, stopBuffer: 1 }).signals[0];
    expect(signal).toMatchObject({ entry: 13, stopLoss: 6, takeProfit: 23.5 });
  });

  it('labels an opposite-trend break as CHoCH', () => {
    const data = [...breakout, ...bars([[13, 9, 12, 10], [11, 6, 10, 6.5]], breakout[4].time + 60)];
    const result = smcAnalyzer.analyze(data, { ...options, rr: 0.5 });
    expect(markers(result, 'bos')).toHaveLength(1);
    expect(markers(result, 'choch')[0]).toMatchObject({ direction: 'bearish', price: 7, detectedIndex: 6 });
    expect(result.signals[0]).toMatchObject({ kind: 'choch', direction: 'sell', entry: 6.5, stopLoss: 14 });
    expect(result.direction).toBe('bearish');
  });

  it('labels the mirrored bullish CHoCH', () => {
    const data = [...breakout, ...bars([[13, 9, 12, 10], [11, 6, 10, 6.5]], breakout[4].time + 60)];
    const result = smcAnalyzer.analyze(mirror(data), { ...options, rr: 1 });
    expect(markers(result, 'choch')[0].direction).toBe('bullish');
    expect(result.signals[0]).toMatchObject({ kind: 'choch', direction: 'buy', stopLoss: 16 });
  });

  it('does not reemit a historical break on an unrelated later bar', () => {
    const data = [...breakout, ...bars([[15, 12, 13, 14]], breakout[4].time + 60)];
    const result = smcAnalyzer.analyze(data, options);
    expect(result.signals).toEqual([]);
    expect(markers(result, 'bos')).toHaveLength(1);
  });
});

describe('SMC/ICT order blocks and three-candle fair value gaps', () => {
  it.each(['bullish', 'bearish'] as const)('detects a clear %s FVG only after the third candle closes', side => {
    const data = side === 'bullish' ? fvg : mirror(fvg);
    expect(zones(smcAnalyzer.analyze(data.slice(0, 2), options), `fvg_${side}`)).toEqual([]);
    const result = smcAnalyzer.analyze(data, options);
    expect(zones(result, `fvg_${side}`)[0]).toMatchObject({
      low: side === 'bullish' ? 10 : 18, high: side === 'bullish' ? 12 : 20,
      fromTime: data[0].time, toTime: data[2].time, detectedIndex: 2, detectedAt: data[2].time, active: true,
    });
    expect(result.signals).toEqual([]);
  });

  it('does not mistake touching boundaries for a gap', () => {
    const data = bars([[10, 8], [12, 9], [14, 10]]);
    expect(zones(smcAnalyzer.analyze(data, options), 'fvg_bullish')).toEqual([]);
  });

  it('requires gap size strictly larger than minGap', () => {
    expect(zones(smcAnalyzer.analyze(fvg, { ...options, minGap: 2 }), 'fvg_bullish')).toEqual([]);
    expect(zones(smcAnalyzer.analyze(fvg, { ...options, minGap: 1.99 }), 'fvg_bullish')).toHaveLength(1);
  });

  it.each(['bullish', 'bearish'] as const)('keeps a partially filled %s FVG active, retires it at a full wick fill', side => {
    const partial = [...fvg, ...bars([[14, 11, 12, 13]], fvg[2].time + 60)];
    const filled = [...partial, ...bars([[13, 9, 12, 11]], partial[3].time + 60)];
    const transform = side === 'bullish' ? (input: Candle[]) => input : mirror;
    const before = smcAnalyzer.analyze(transform(partial), options);
    const after = smcAnalyzer.analyze(transform(filled), options);
    expect(zones(before, `fvg_${side}`)[0].active).toBe(true);
    expect(zones(after, `fvg_${side}`)[0]).toMatchObject({ active: false, toTime: filled[4].time, detectedIndex: 2 });
  });

  it.each(['bullish', 'bearish'] as const)('anchors the %s order block to the last opposite candle BEFORE the break', side => {
    const data = side === 'bullish' ? breakout : mirror(breakout);
    const result = smcAnalyzer.analyze(data, options);
    expect(zones(result, `order_block_${side}`)[0]).toMatchObject({
      low: side === 'bullish' ? 7 : 19, high: side === 'bullish' ? 11 : 23,
      fromTime: data[2].time, toTime: data[4].time, detectedIndex: 4, active: true,
    });
    expect(zones(smcAnalyzer.analyze(data.slice(0, -1), options), `order_block_${side}`)).toEqual([]);
  });

  it('respects the order block lookback and does not fall back to a same-direction body', () => {
    expect(zones(smcAnalyzer.analyze(breakout, { ...options, orderBlockLookback: 1 }), 'order_block_bullish')).toEqual([]);
  });

  it.each(['bullish', 'bearish'] as const)('invalidates the %s order block only on a subsequent close beyond its far boundary', side => {
    const touched = [...breakout, ...bars([[12, 6, 10, 8]], breakout[4].time + 60)];
    const invalidated = [...touched, ...bars([[10, 5, 8, 6]], touched[5].time + 60)];
    const transform = side === 'bullish' ? (input: Candle[]) => input : mirror;
    expect(zones(smcAnalyzer.analyze(transform(touched), options), `order_block_${side}`)[0].active).toBe(true);
    expect(zones(smcAnalyzer.analyze(transform(invalidated), options), `order_block_${side}`)[0]).toMatchObject({ active: false, toTime: invalidated[6].time });
  });
});

describe('SMC/ICT confirmed equal-high / equal-low liquidity', () => {
  it.each(['high', 'low'] as const)('builds an equal-%s level from two distinct confirmed swings', side => {
    const data = side === 'high' ? equalHighs : mirror(equalHighs);
    expect(levels(smcAnalyzer.analyze(data.slice(0, 4), options), `equal_${side}s`)).toEqual([]);
    expect(levels(smcAnalyzer.analyze(data, options), `equal_${side}s`)[0]).toMatchObject({
      touches: 2, price: side === 'high' ? 10 : 20, detectedIndex: 4, detectedAt: data[4].time, active: true,
    });
  });

  it('requires at least two distinct pivots even when minTouches is one', () => {
    expect(levels(smcAnalyzer.analyze(equalHighs.slice(0, 3), { ...options, minTouches: 1 }), 'equal_highs')).toEqual([]);
  });

  it('honors a larger minimum touch count', () => {
    expect(levels(smcAnalyzer.analyze(equalHighs, { ...options, minTouches: 3 }), 'equal_highs')).toEqual([]);
    const third = [...equalHighs, ...bars([[10, 7], [9, 6]], equalHighs[4].time + 60)];
    expect(levels(smcAnalyzer.analyze(third, { ...options, minTouches: 3 }), 'equal_highs')[0]).toMatchObject({ touches: 3, detectedIndex: 6 });
  });

  it('uses an absolute equality tolerance and records the outer pool boundary', () => {
    const data = equalHighs.map((candle, i) => i === 3 ? { ...candle, high: 10.1 } : candle);
    expect(levels(smcAnalyzer.analyze(data, options), 'equal_highs')).toEqual([]);
    expect(levels(smcAnalyzer.analyze(data, { ...options, levelTolerance: 0.11 }), 'equal_highs')[0]).toMatchObject({ touches: 2, price: 10.1 });
  });

  it.each(['high', 'low'] as const)('emits a %s sweep only after a wick breach and close reclaim', side => {
    const data = [...equalHighs, ...bars([[11, 7, 9, 9]], equalHighs[4].time + 60)];
    const result = smcAnalyzer.analyze(side === 'high' ? data : mirror(data), options);
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0]).toMatchObject({
      kind: `liquidity_sweep_${side}`, direction: side === 'high' ? 'sell' : 'buy', barIndex: 5,
      entry: side === 'high' ? 9 : 21, stopLoss: side === 'high' ? 11 : 19,
    });
    expect(levels(result, `equal_${side}s`)[0].active).toBe(false);
  });

  it('does not treat a close breakout as a liquidity sweep', () => {
    const data = [...equalHighs, ...bars([[12, 8, 9, 11]], equalHighs[4].time + 60)];
    expect(markers(smcAnalyzer.analyze(data, options), 'liquidity_sweep_high')).toEqual([]);
  });

  it('does not treat boundary equality as a reclaimed sweep', () => {
    const data = [...equalHighs, ...bars([[11, 7, 9, 10]], equalHighs[4].time + 60)];
    expect(markers(smcAnalyzer.analyze(data, options), 'liquidity_sweep_high')).toEqual([]);
  });

  it('never retroactively sweeps a pool whose second swing was not confirmed before the wick', () => {
    const unconfirmed = bars([[9, 6], [10, 7], [9, 6], [10, 7], [11, 7, 9, 9]]);
    const result = smcAnalyzer.analyze(unconfirmed, options);
    expect(levels(result, 'equal_highs')).toEqual([]);
    expect(markers(result, 'liquidity_sweep_high')).toEqual([]);
  });

  it('retires a swept pool so later wicks cannot trigger it repeatedly', () => {
    const data = [...equalHighs, ...bars([[11, 7, 9, 9], [12, 7, 9, 9]], equalHighs[4].time + 60)];
    const result = smcAnalyzer.analyze(data, options);
    expect(markers(result, 'liquidity_sweep_high')).toHaveLength(1);
    expect(result.signals.filter(signal => signal.kind === 'liquidity_sweep_high')).toEqual([]);
  });
});

describe('SMC/ICT premium, discount and configured killzones', () => {
  it('splits the selected rolling high-low range at its midpoint', () => {
    const result = smcAnalyzer.analyze(breakout, options);
    expect(zones(result, 'discount')[0]).toMatchObject({ low: 7, high: 10.5, detectedIndex: 4, fromTime: breakout[0].time });
    expect(zones(result, 'premium')[0]).toMatchObject({ low: 10.5, high: 14 });
    expect(levels(result, 'equilibrium')[0].price).toBe(10.5);
    const lastTwo = smcAnalyzer.analyze(breakout, { ...options, rangeLookback: 2 });
    expect(zones(lastTwo, 'discount')[0]).toMatchObject({ low: 8, high: 11, fromTime: breakout[3].time });
  });

  it('does not emit zero-height zones for flat prices', () => {
    const result = smcAnalyzer.analyze(bars([[10, 10], [10, 10], [10, 10]]), options);
    expect(result.overlays).toEqual([]);
  });

  it('does not emit a zero-height half-range when a midpoint rounds to an endpoint', () => {
    const data = bars([[1 + Number.EPSILON, 1]]);
    const result = smcAnalyzer.analyze(data, options);
    expect(validateAnalysisResult(result, data, 'smc')).toEqual(result);
    expect(zones(result).every(item => item.low < item.high)).toBe(true);
  });

  it('creates session overlays only for enabled configured windows within the observed range', () => {
    expect(zones(smcAnalyzer.analyze(breakout, options)).filter(item => item.kind.startsWith('killzone_'))).toEqual([]);
    const result = smcAnalyzer.analyze(breakout, { ...options, sessions: london });
    expect(zones(result, 'killzone_london')[0]).toMatchObject({ fromTime: breakout[0].time, toTime: breakout[4].time, low: 7, high: 14, active: true, detectedIndex: 4 });
    expect(zones(result).filter(item => item.kind.startsWith('killzone_'))).toHaveLength(1);
  });

  it('gates ICT entries by killzone by default but keeps structural overlays available', () => {
    const result = ictAnalyzer.analyze(breakout, options);
    expect(result.signals).toEqual([]);
    expect(markers(result, 'bos')).toHaveLength(1);
    expect(ictAnalyzer.analyze(breakout, { ...options, sessions: london }).signals[0]).toMatchObject({ analyzerId: 'ict', kind: 'bos' });
  });

  it('allows explicit killzone override on both analyzers', () => {
    expect(ictAnalyzer.analyze(breakout, { ...options, requireKillzone: false }).signals).toHaveLength(1);
    expect(smcAnalyzer.analyze(breakout, { ...options, requireKillzone: true }).signals).toEqual([]);
  });

  it('uses configured UTC offset instead of the host timezone', () => {
    const settings: SessionSettings = { ...off, utcOffsetMinutes: 60, london: { enabled: true, startMinute: 600, endMinute: 660 } };
    expect(ictAnalyzer.analyze(breakout, { ...options, sessions: settings }).signals).toHaveLength(1);
    expect(ictAnalyzer.analyze(breakout, { ...options, sessions: { ...settings, utcOffsetMinutes: 0 } }).signals).toEqual([]);
  });

  it('treats the configured session end as exclusive', () => {
    const settings = { ...off, london: { enabled: true, startMinute: 540, endMinute: 544 } };
    expect(ictAnalyzer.analyze(breakout, { ...options, sessions: settings }).signals).toEqual([]);
    expect(zones(ictAnalyzer.analyze(breakout, { ...options, sessions: settings }), 'killzone_london')[0].active).toBe(false);
  });

  it('supports a session crossing midnight', () => {
    const data = breakout.map(item => ({ ...item, time: item.time - 9 * 3600 }));
    const settings = { ...off, london: { enabled: true, startMinute: 1380, endMinute: 60 } };
    expect(ictAnalyzer.analyze(data, { ...options, sessions: settings }).signals).toHaveLength(1);
  });
});

describe('SMC/ICT determinism and boundaries', () => {
  it('does not mutate frozen inputs or options', () => {
    const data = Object.freeze(breakout.map(candle => Object.freeze({ ...candle })));
    const settings = Object.freeze({ ...options, rr: 1.5 });
    expect(smcAnalyzer.analyze(data, settings)).toEqual(smcAnalyzer.analyze(breakout, { ...options, rr: 1.5 }));
  });

  it('is stateless: future calls cannot change a previously computed prefix', () => {
    const prefix = smcAnalyzer.analyze(breakout, options);
    const copy = JSON.parse(JSON.stringify(prefix));
    smcAnalyzer.analyze([...breakout, ...bars([[12, 5, 10, 6]], breakout[4].time + 60)], options);
    expect(prefix).toEqual(copy);
    expect(smcAnalyzer.analyze(breakout, options)).toEqual(copy);
  });

  it('never exposes a confirmation or final-bar signal from a future prefix', () => {
    const data = [...breakout, ...bars([[13, 9, 12, 10], [11, 6, 10, 6.5], [10, 5, 7, 6]], breakout[4].time + 60)];
    for (let count = 1; count <= data.length; count++) {
      const prefix = data.slice(0, count);
      const result = smcAnalyzer.analyze(prefix, { ...options, sessions: london });
      expect(validateAnalysisResult(result, prefix, smcAnalyzer.id)).toEqual(result);
      expect(result.asOf).toBe(prefix[count - 1].time);
      for (const overlay of result.overlays) {
        expect(overlay.detectedIndex).toBeLessThan(count);
        expect(overlay.detectedAt).toBe(prefix[overlay.detectedIndex].time);
        if (overlay.type !== 'marker') {
          expect(overlay.toTime).toBeLessThanOrEqual(prefix[count - 1].time);
          expect(overlay.fromTime).toBeLessThanOrEqual(overlay.toTime);
        } else expect(overlay.time).toBeLessThanOrEqual(overlay.detectedAt);
      }
      expect(new Set(result.overlays.map(item => item.id)).size).toBe(result.overlays.length);
      for (const signal of result.signals) {
        expect(signal.barIndex).toBe(count - 1);
        expect(signal.entry).toBe(prefix[count - 1].close);
        expect(signal.score).toBeGreaterThanOrEqual(0);
        expect(signal.score).toBeLessThanOrEqual(100);
      }
    }
  });

  it('rejects malformed OHLC, duplicate timestamps, and invalid options', () => {
    expect(() => smcAnalyzer.analyze([{ ...breakout[0], low: 20 }], options)).toThrow();
    expect(() => smcAnalyzer.analyze([breakout[0], breakout[0]], options)).toThrow();
    expect(() => smcAnalyzer.analyze(breakout, { ...options, rr: 0 })).toThrow();
    expect(() => smcAnalyzer.analyze(breakout, { ...options, minGap: -1 })).toThrow();
  });
});
