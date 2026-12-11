import { describe, expect, it } from 'vitest';
import { AnalyzerRegistry, createAnalyzerRegistry } from './analyzerRegistry.js';
import { emptyAnalysis, makeSignal } from './analysisPrimitives.js';
import { runBacktest } from './backtester.js';
import type { AnalyzerOptions, Candle, StrategyAnalyzer } from './strategyAnalyzer.js';

const start = Date.parse('2026-01-05T23:00:00Z') / 1000;
const breakout: Candle[] = [
  [9, 10, 8, 9], [10, 12, 9, 11], [10, 11, 7, 8], [9, 11.5, 8, 10], [10, 14, 10, 13],
].map(([open, high, low, close], i) => ({ time: start + i * 60, open, high, low, close, volume: 1 }));
const options: AnalyzerOptions = { swingLeft: 1, swingRight: 1, minTouches: 1 };
const noop = (): StrategyAnalyzer => ({ id: 'example', name: 'Example', analyze: emptyAnalysis });

describe('pluggable analyzer registry', () => {
  it('registers the three built-ins in independent registries', () => {
    const first = createAnalyzerRegistry(), second = createAnalyzerRegistry();
    expect(first.list().map(item => item.id)).toEqual(['ict', 'ict2', 'smc', 'snr', 'trend']);
    first.register(noop());
    expect(second.list()).toHaveLength(5);
    expect(() => second.get('example')).toThrow('ANALYZER_NOT_FOUND');
  });

  it('rejects duplicate IDs without replacing the existing analyzer', () => {
    const registry = new AnalyzerRegistry().register(noop());
    expect(() => registry.register({ ...noop(), name: 'Replacement' })).toThrow('ANALYZER_ALREADY_REGISTERED');
    expect(registry.get('example').name).toBe('Example');
  });

  it.each([null, {}, { ...noop(), id: '../bad' }, { ...noop(), id: 1 }, { ...noop(), id: 'UPPER' },
    { ...noop(), name: '' }, { ...noop(), name: 'x'.repeat(101) }, { ...noop(), analyze: null }])('rejects malformed plugins (%j)', plugin => {
    expect(() => new AnalyzerRegistry().register(plugin as StrategyAnalyzer)).toThrow('VALIDATION_ERROR');
  });

  it('captures registered metadata and function and does not expose mutable registrations', () => {
    const plugin = { id: 'example', name: 'Example', analyze: emptyAnalysis };
    const registry = new AnalyzerRegistry().register(plugin);
    plugin.id = 'changed'; plugin.name = 'Changed'; plugin.analyze = () => { throw new Error('replaced'); };
    expect(registry.get('example').name).toBe('Example');
    expect(Object.isFrozen(registry.get('example'))).toBe(true);
    expect(registry.analyze('example', [])).toEqual(emptyAnalysis([]));
    registry.list()[0].name = 'mutated list';
    expect(registry.list()[0].name).toBe('Example');
  });

  it('gives the plugin frozen copied candles/options and copies its output', () => {
    const candles = breakout.slice(0, 1);
    let returned = emptyAnalysis(candles);
    const plugin: StrategyAnalyzer = { ...noop(), analyze(received, config) {
      expect(received).not.toBe(candles);
      expect(received[0]).not.toBe(candles[0]);
      expect(Object.isFrozen(received)).toBe(true);
      expect(Object.isFrozen(received[0])).toBe(true);
      expect(Object.isFrozen(config)).toBe(true);
      expect(config).toEqual({ rr: 3 });
      returned = emptyAnalysis(received);
      return returned;
    } };
    const result = new AnalyzerRegistry().register(plugin).analyze('example', candles, { rr: 3 });
    returned.score = 99;
    expect(result.score).toBe(0);
  });

  it('rejects malformed chronology before invoking a plugin', () => {
    let called = false;
    const plugin: StrategyAnalyzer = { ...noop(), analyze(candles) { called = true; return emptyAnalysis(candles); } };
    expect(() => new AnalyzerRegistry().register(plugin).analyze('example', [breakout[1], breakout[0]])).toThrow('VALIDATION_ERROR');
    expect(called).toBe(false);
  });

  it('rejects backdated plugin signals even when called through get()', () => {
    const plugin: StrategyAnalyzer = { ...noop(), analyze(candles) {
      const signal = makeSignal({ analyzerId: 'example', kind: 'entry', direction: 'buy', barIndex: 0,
        candles, stopLoss: 7, rr: 2, score: 50, reason: 'Example' })!;
      return { ...emptyAnalysis(candles), signals: [signal] };
    } };
    expect(() => new AnalyzerRegistry().register(plugin).get('example').analyze(breakout)).toThrow('VALIDATION_ERROR');
  });

  it('preserves the ICT session default through registry and backtesting', () => {
    const registry = createAnalyzerRegistry();
    // 23:04 UTC is outside all default session windows.
    expect(registry.analyze('smc', breakout, options).signals).toHaveLength(1);
    expect(registry.analyze('ict', breakout, options).signals).toHaveLength(0);
    expect(registry.analyze('ict', breakout, { ...options, requireKillzone: false }).signals).toHaveLength(1);
    expect(runBacktest(registry.get('ict'), breakout, { analyzerOptions: options }).pendingSignals).toHaveLength(0);
    expect(runBacktest(registry.get('ict'), breakout, { analyzerOptions: { ...options, requireKillzone: false } }).pendingSignals).toHaveLength(1);
  });

  it('fills a real SMC signal only after its confirmation close at the next open', () => {
    const data = [...breakout, { time: start + 300, open: 14, high: 28, low: 13, close: 27, volume: 1 }];
    const result = runBacktest(createAnalyzerRegistry().get('smc'), data, { analyzerOptions: options, rr: 2 });
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]).toMatchObject({ signalBarIndex: 4, signalTime: breakout[4].time,
      entryBarIndex: 5, entry: 14, stopLoss: 7, takeProfit: 28, exit: 28, grossR: 2, netR: 2 });
    expect(result.stats).toMatchObject({ tradeCount: 1, winRate: 100, avgR: 2, maxDrawdownR: 0, confidence: 'low' });
  });
});

// Seeded histories supplement explicit pattern fixtures with interleaved swings,
// gaps and trend changes. They do not use the wall clock or network.
function history(seed: number): Candle[] {
  let state = seed, price = 100;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
  return Array.from({ length: 70 }, (_, i) => {
    const open = price + (random() - 0.5) * 4;
    const close = open + (random() - 0.5) * 8;
    price = close;
    return { time: start + i * 3600, open, close, high: Math.max(open, close) + random() * 3,
      low: Math.min(open, close) - random() * 3, volume: random() * 100 };
  });
}

describe('built-in causal integration', () => {
  for (const id of ['snr', 'smc', 'ict']) {
    it(`${id} retains historical detection events unchanged across every prefix`, () => {
      const registry = createAnalyzerRegistry();
      let eventCount = 0;
      for (const seed of [7, 18, 29]) {
        const data = history(seed);
        const full = registry.analyze(id, data, { ...options, levelTolerance: 1, requireKillzone: false });
        const events = full.overlays.filter(item => item.type === 'marker');
        eventCount += events.length;
        for (let length = 1; length <= data.length; length++) {
          const prefix = registry.analyze(id, data.slice(0, length), { ...options, levelTolerance: 1, requireKillzone: false });
          expect(prefix.overlays.filter(item => item.type === 'marker')).toEqual(events.filter(item => item.detectedIndex < length));
          expect(prefix.signals.every(signal => signal.barIndex === length - 1 && signal.time === data[length - 1].time)).toBe(true);
        }
      }
      expect(eventCount).toBeGreaterThan(10);
    });

    it(`${id} gives identical results regardless of other runs and added future candles`, () => {
      const registry = createAnalyzerRegistry();
      const data = history(7), snapshot = structuredClone(data);
      const config = { ...options, requireKillzone: false };
      const first = registry.analyze(id, data.slice(0, 40), config);
      const shortRun = runBacktest(registry.get(id), data.slice(0, 40), { analyzerOptions: config });
      registry.analyze(id, history(18), { rr: 3 });
      const fullRun = runBacktest(registry.get(id), data, { analyzerOptions: config });
      expect(registry.analyze(id, data.slice(0, 40), config)).toEqual(first);
      expect(fullRun.trades.filter(trade => trade.exitBarIndex < 40)).toEqual(shortRun.trades);
      expect(fullRun.equityCurve.filter(point => point.barIndex < 40)).toEqual(shortRun.equityCurve);
      expect(data).toEqual(snapshot);
    });
  }
});
