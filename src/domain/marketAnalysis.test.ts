import { describe, expect, it, vi } from 'vitest';
import { defaultSessionSettings } from '../../shared/archive.js';
import { analysisModelKey, AnalysisModelCache, canonicalAnalysisValue, type AnalysisModelResult,
  type AnalysisRunInput, type AnalysisSetupStats, type StrategyAnalysisResult } from '../../shared/analysisEngine.js';
import { AnalyzerRegistry } from './analyzerRegistry.js';
import { emptyAnalysis, makeSignal } from './analysisPrimitives.js';
import type { BacktestTrade } from './backtester.js';
import { bestStrategyId, estimateDirection, runMarketAnalysis, sampleConfidence, selectCurrentSignal, summarizeSetup } from './marketAnalysis.js';
import type { AnalysisSignal, Candle, SignalDirection, StrategyAnalyzer } from './strategyAnalyzer.js';

const bar = (index: number, change: Partial<Candle> = {}): Candle => ({ time: 1_000 + index * 60,
  open: 100, high: 100.5, low: 99.5, close: 100, volume: 1, ...change });
const candles = [bar(0), bar(1, { high: 103 }), bar(2), bar(3, { low: 98 }), bar(4),
  bar(5, { low: 97 }), bar(6), bar(7, { low: 98 }), bar(8)];
const fixtures: Record<number, { kind: string; direction: SignalDirection }> = {
  0: { kind: 'bos', direction: 'buy' }, 2: { kind: 'fvg', direction: 'buy' },
  4: { kind: 'bos', direction: 'sell' }, 6: { kind: 'bos', direction: 'buy' }, 8: { kind: 'bos', direction: 'buy' },
};
function fixtureAnalyzer() {
  return { id: 'fixture', name: 'Fixture', analyze: vi.fn<StrategyAnalyzer['analyze']>((history, options) => {
    const last = history.length - 1;
    const setup = fixtures[last];
    const result = emptyAnalysis(history);
    if (setup) {
      const signal = makeSignal({ analyzerId: 'fixture', kind: setup.kind, direction: setup.direction,
        barIndex: last, candles: history, stopLoss: setup.direction === 'buy' ? 99 : 101,
        rr: options?.rr ?? 2, score: 80, reason: 'fixture' })!;
      result.signals.push(signal); result.score = 80; result.direction = setup.direction === 'buy' ? 'bullish' : 'bearish';
    }
    return result;
  }) };
}
function input(change: Partial<AnalysisRunInput> = {}): AnalysisRunInput {
  return { selection: { provider: 'binance', symbol: 'BTCUSDT', timeframe: 'M1' }, candles,
    sessions: structuredClone(defaultSessionSettings), strategies: [{ strategyId: 'strategy-a', analyzerId: 'fixture' }], ...change };
}
function run(change: Partial<AnalysisRunInput> = {}) {
  const analyzer = fixtureAnalyzer();
  return runMarketAnalysis(input(change), { registry: new AnalyzerRegistry().register(analyzer) });
}
const trade = (netR: number, change: Partial<BacktestTrade> = {}): BacktestTrade => ({ signalId: 'test', direction: 'buy',
  signalBarIndex: 0, signalTime: 1, entryBarIndex: 1, entryTime: 2, entry: 100, stopLoss: 99,
  takeProfit: 102, initialRisk: 1, exitBarIndex: 2, exitTime: 3, exit: netR > 0 ? 102 : 99,
  exitReason: netR > 0 ? 'takeProfit' : 'stopLoss', ambiguous: false, grossR: netR, netR, ...change });
function signal(change: Partial<AnalysisSignal> = {}): AnalysisSignal {
  return { id: 'test', analyzerId: 'fixture', kind: 'bos', direction: 'buy', barIndex: 8,
    time: candles[8].time, entry: 100, stopLoss: 99, takeProfit: 102, score: 80, reason: 'fixture', ...change };
}
function stats(count = 30, avgR = 0.5): AnalysisSetupStats {
  return { sampleSize: count, wins: count / 2, losses: count / 2, breakeven: 0, winRate: 50,
    avgR, totalR: count * avgR, profitFactor: 2, profitFactorState: 'finite', confidence: sampleConfidence(count),
    maxDrawdownR: 2, ambiguousTrades: 0 };
}
function strategy(id: string, changes: Partial<StrategyAnalysisResult> = {}): StrategyAnalysisResult {
  const sample = stats();
  return { strategyId: id, analyzerId: 'fixture', currentAnalysis: emptyAnalysis(candles), selectedSignal: signal(),
    stats: sample, overallStats: null, estimate: estimateDirection(signal(), sample), error: null, cacheHit: false, ...changes };
}
function model(): AnalysisModelResult {
  const result = run().strategies[0];
  return { currentAnalysis: result.currentAnalysis!, selectedSignal: result.selectedSignal, stats: result.stats,
    overallStats: result.overallStats!, estimate: result.estimate };
}

describe('same-setup historical cohort', () => {
  it('includes only closed outcomes with the current kind AND direction', () => {
    const result = run();
    expect(result).toMatchObject({ selection: input().selection, asOf: candles[8].time, candleCount: 9, bestStrategyId: null });
    const item = result.strategies[0];
    expect(item.error).toBeNull();
    expect(item.overallStats).toMatchObject({ tradeCount: 4, wins: 2, losses: 2 });
    expect(item.stats).toMatchObject({ sampleSize: 2, wins: 1, losses: 1, avgR: 0.5, profitFactor: 2, maxDrawdownR: 1 });
    expect(item.estimate).toMatchObject({ target: 70, up: 70, down: 30, sampleSize: 2, confidence: 'low', priorWeight: 2 });
  });
  it('excludes future outcomes from an earlier prefix and returns no estimate at n=0', () => {
    const result = run({ candles: candles.slice(0, 5) }).strategies[0];
    expect(result.selectedSignal?.direction).toBe('sell');
    expect(result.overallStats?.tradeCount).toBe(2);
    expect(result.stats?.sampleSize).toBe(0);
    expect(result.estimate).toBeNull();
  });
  it('does not use unrelated overall wins when the current setup has no history', () => {
    const result = run({ candles: candles.slice(0, 3) }).strategies[0];
    expect(result.overallStats?.winRate).toBe(100);
    expect(result.selectedSignal?.kind).toBe('fvg');
    expect(result.stats?.sampleSize).toBe(0);
    expect(result.estimate).toBeNull();
  });
  it('does not manufacture a probability on a bar without a fresh signal', () => {
    const result = run({ candles: candles.slice(0, 8) }).strategies[0];
    expect(result.selectedSignal).toBeNull(); expect(result.stats).toBeNull(); expect(result.estimate).toBeNull();
    expect(result.overallStats?.tradeCount).toBe(4);
  });
  it('accepts no completed candles without fabricated samples', () => {
    expect(run({ candles: [] }).strategies[0]).toMatchObject({ currentAnalysis: emptyAnalysis([]), selectedSignal: null,
      stats: null, estimate: null, overallStats: { tradeCount: 0 } });
  });
  it('keeps unfinished historical positions out of the sample', () => {
    const unchanged = candles.map(candle => ({ ...candle, high: 100.5, low: 99.5 }));
    const result = run({ candles: unchanged }).strategies[0];
    expect(result.stats?.sampleSize).toBe(0); expect(result.estimate).toBeNull();
    expect(result.overallStats?.tradeCount).toBe(0);
  });
  it('changes the historical barrier outcomes when RR changes', () => {
    const result = run({ strategies: [{ strategyId: 'rr4', analyzerId: 'fixture', options: { rr: 4 } }] }).strategies[0];
    expect(result.stats?.wins).toBe(0);
    expect(result.selectedSignal?.takeProfit).toBe(104);
    expect(result.estimate?.target).toBeLessThan(70);
  });
  it('marks ambiguous bars and takes the conservative stop outcome', () => {
    const changed = candles.map(candle => ({ ...candle })); changed[1].low = 98;
    const result = run({ candles: changed }).strategies[0];
    expect(result.stats).toMatchObject({ sampleSize: 2, wins: 0, losses: 2, ambiguousTrades: 1 });
    expect(result.estimate?.target).toBe(45);
  });
  it('supplies configured sessions while preserving the plugin killzone default', () => {
    const analyzer = fixtureAnalyzer();
    const request = input(); request.sessions.utcOffsetMinutes = 300;
    runMarketAnalysis(request, { registry: new AnalyzerRegistry().register(analyzer) });
    for (const [, options] of analyzer.analyze.mock.calls) {
      expect(options?.sessions?.utcOffsetMinutes).toBe(300);
      expect(options).not.toHaveProperty('requireKillzone');
    }
  });
  it('does not mutate candles, strategy options, or settings', () => {
    const request = input({ strategies: [{ strategyId: 'one', analyzerId: 'fixture', options: { rr: 2 } }] });
    const before = structuredClone(request);
    runMarketAnalysis(request, { registry: new AnalyzerRegistry().register(fixtureAnalyzer()) });
    expect(request).toEqual(before);
  });
});

describe('signal priority and conditional estimates', () => {
  it('requires agreement in direction and uses stable score/ID priority', () => {
    expect(selectCurrentSignal([])).toBeNull();
    expect(selectCurrentSignal([signal(), signal({ id: 'sell', direction: 'sell' })])).toBeNull();
    expect(selectCurrentSignal([signal({ id: 'z' }), signal({ id: 'a' })])?.id).toBe('a');
    expect(selectCurrentSignal([signal({ id: 'a', score: 60 }), signal({ id: 'z', score: 90 })])?.id).toBe('z');
  });
  it('maps a sell target probability to down, preserving the 100% complement', () => {
    const result = estimateDirection(signal({ direction: 'sell' }), stats(30));
    expect(result?.target).toBeCloseTo(52.5);
    expect(result?.down).toBeCloseTo(52.5); expect(result?.up).toBeCloseTo(47.5);
    expect(result!.up + result!.down).toBe(100);
  });
  it('confluence influences the weak prior but historical n dominates as it grows', () => {
    const low = estimateDirection(signal({ score: 0 }), stats(30))!;
    const high = estimateDirection(signal({ score: 100 }), stats(30))!;
    expect(high.up - low.up).toBeCloseTo(100 / 32);
    const largeLow = estimateDirection(signal({ score: 0 }), stats(1000))!;
    const largeHigh = estimateDirection(signal({ score: 100 }), stats(1000))!;
    expect(largeHigh.up - largeLow.up).toBeLessThan(0.1);
  });
  it('does not invent 50% when either the signal or evidence is absent', () => {
    expect(estimateDirection(null, stats())).toBeNull();
    expect(estimateDirection(signal(), null)).toBeNull();
    expect(estimateDirection(signal(), stats(0))).toBeNull();
  });
  it.each([-1, 101, NaN, Infinity])('rejects an invalid confluence score %s', score => {
    expect(() => estimateDirection(signal({ score }), stats())).toThrow('VALIDATION_ERROR');
  });
  it.each([-1, 31, 2.2])('rejects invalid win counts %s', wins => {
    expect(() => estimateDirection(signal(), { ...stats(), wins })).toThrow('VALIDATION_ERROR');
  });
  it.each([[0, 'low'], [29, 'low'], [30, 'medium'], [100, 'medium'], [101, 'high']] as const)('uses n=%s → %s', (n, confidence) => {
    expect(sampleConfidence(n)).toBe(confidence);
  });
  it.each([-1, 0.2, Infinity, NaN])('rejects invalid sample size %s', count => {
    expect(() => sampleConfidence(count)).toThrow('VALIDATION_ERROR');
  });
});

describe('same-setup performance summary and best-strategy gate', () => {
  it('uses the initial zero peak for drawdown, including early losses', () => {
    expect(summarizeSetup([-1, -1, 2, -1, 2].map(r => trade(r)))).toMatchObject({ sampleSize: 5, wins: 2,
      losses: 3, winRate: 40, avgR: 0.2, totalR: 1, maxDrawdownR: 2, profitFactor: 4 / 3 });
  });
  it('represents empty/no-loss/no-movement PF without an invented finite ratio', () => {
    expect(summarizeSetup([])).toMatchObject({ sampleSize: 0, avgR: null, winRate: null, profitFactor: null, profitFactorState: 'noMovement' });
    expect(summarizeSetup([trade(2)])).toMatchObject({ profitFactor: null, profitFactorState: 'noLosses' });
    expect(summarizeSetup([trade(0)])).toMatchObject({ breakeven: 1, profitFactor: null, profitFactorState: 'noMovement' });
  });
  it('rejects forced-end and nonfinite returns', () => {
    expect(() => summarizeSetup([trade(1, { exitReason: 'endOfData' })])).toThrow('VALIDATION_ERROR');
    expect(() => summarizeSetup([trade(NaN)])).toThrow('VALIDATION_ERROR');
  });
  it('rejects finite-input arithmetic overflow, including a profit-factor quotient', () => {
    expect(() => summarizeSetup([trade(Number.MAX_VALUE), trade(Number.MAX_VALUE)])).toThrow('STATS_OVERFLOW');
    expect(() => summarizeSetup([trade(1), trade(-Number.MIN_VALUE)])).toThrow('STATS_OVERFLOW');
  });
  it('preserves small changes between large positive and negative outcomes', () => {
    expect(summarizeSetup([trade(1e16), trade(1), trade(-1e16)]).totalR).toBe(1);
  });
  it('requires at least 30 matching completed trades and positive expectancy', () => {
    expect(bestStrategyId([strategy('few', { stats: stats(28, 3) })])).toBeNull();
    expect(bestStrategyId([strategy('negative', { stats: stats(40, -0.1) })])).toBeNull();
    expect(bestStrategyId([strategy('zero', { stats: stats(40, 0) })])).toBeNull();
    expect(bestStrategyId([strategy('good')])).toBe('good');
  });
  it('does not highlight a result with an error, missing estimate, or no current signal', () => {
    for (const change of [{ error: 'ANALYSIS_FAILED' }, { estimate: null }, { selectedSignal: null }]) {
      expect(bestStrategyId([strategy('bad', change)])).toBeNull();
    }
  });
  it('ranks expectancy, then profit factor, then winrate without rewarding weak samples', () => {
    expect(bestStrategyId([strategy('a'), strategy('b', { stats: stats(40, 0.6) })])).toBe('b');
    expect(bestStrategyId([strategy('a'), strategy('b', { stats: { ...stats(), profitFactor: 3 } })])).toBe('b');
    expect(bestStrategyId([strategy('a'), strategy('b', { stats: { ...stats(), winRate: 60 } })])).toBe('b');
    expect(bestStrategyId([strategy('a'), strategy('b', { stats: { ...stats(), profitFactor: null, profitFactorState: 'noLosses' } })])).toBe('b');
  });
  it('does not arbitrarily highlight identical clones or statistical ties', () => {
    expect(bestStrategyId([strategy('a'), strategy('b')])).toBeNull();
    expect(bestStrategyId([strategy('a', { stats: stats(30) }), strategy('b', { stats: stats(100) })])).toBeNull();
  });
});

describe('analysis validation and isolation', () => {
  it('reports a failed strategy while continuing unaffected models', () => {
    const result = run({ strategies: [{ strategyId: 'bad', analyzerId: 'unknown' }, { strategyId: 'good', analyzerId: 'fixture' }] });
    expect(result.strategies[0].error).toBe('ANALYZER_NOT_FOUND');
    expect(result.strategies[1].stats?.sampleSize).toBe(2);
  });
  it('does not leak arbitrary plugin exception messages', () => {
    const registry = new AnalyzerRegistry().register({ id: 'bad', name: 'Bad', analyze() { throw new Error('local private detail'); } });
    expect(runMarketAnalysis(input({ strategies: [{ strategyId: 'bad', analyzerId: 'bad' }] }), { registry }).strategies[0].error).toBe('ANALYSIS_FAILED');
  });
  it.each([{ rr: NaN }, { rr: 0 }, { rr: 101 }, null])('rejects invalid model options without aborting the page: %s', options => {
    const request = input({ strategies: [{ strategyId: 'bad', analyzerId: 'fixture', options: options as never }] });
    expect(runMarketAnalysis(request, { registry: new AnalyzerRegistry().register(fixtureAnalyzer()) }).strategies[0].error).toBe('VALIDATION_ERROR');
  });
  it('rejects excess candles and duplicate strategy IDs', () => {
    expect(() => run({ candles: Array.from({ length: 1001 }, (_, index) => bar(index)) })).toThrow('VALIDATION_ERROR');
    expect(() => run({ strategies: [...input().strategies, ...input().strategies] })).toThrow('VALIDATION_ERROR');
  });
  it('rejects nonchronological candles and invalid selections', () => {
    expect(() => run({ candles: [bar(1), bar(0)] })).toThrow('VALIDATION_ERROR');
    expect(() => run({ selection: { ...input().selection, symbol: '../oops' } })).toThrow('VALIDATION_ERROR');
    expect(() => run({ selection: { ...input().selection, timeframe: 'M2' as never } })).toThrow('VALIDATION_ERROR');
  });
});

describe('content-based model cache', () => {
  it('reuses identical clones while attaching their own strategy IDs', () => {
    const analyzer = fixtureAnalyzer(), progress = vi.fn();
    const result = runMarketAnalysis(input({ strategies: [{ strategyId: 'a', analyzerId: 'fixture' }, { strategyId: 'b', analyzerId: 'fixture' }] }),
      { registry: new AnalyzerRegistry().register(analyzer), onProgress: progress });
    expect(analyzer.analyze).toHaveBeenCalledTimes(candles.length);
    expect(result.strategies.map(row => [row.strategyId, row.cacheHit])).toEqual([['a', false], ['b', true]]);
    expect(progress.mock.calls.map(args => args.slice(0, 2))).toEqual([[1, 2], [2, 2]]);
    result.strategies[0].currentAnalysis!.signals[0].score = 0;
    expect(result.strategies[1].currentAnalysis!.signals[0].score).toBe(80);
  });
  it('keeps cache values safe from both caller and reader mutation', () => {
    const cache = new AnalysisModelCache(2), result = model(); cache.set('a', result);
    result.estimate!.up = 0;
    expect(cache.get('a')!.estimate!.up).toBe(70);
    const copy = cache.get('a')!; copy.estimate!.up = 1;
    expect(cache.get('a')!.estimate!.up).toBe(70);
  });
  it('evicts the least recently read entry and never exceeds capacity', () => {
    const cache = new AnalysisModelCache(2), result = model();
    cache.set('a', result); cache.set('b', result); cache.get('a'); cache.set('c', result);
    expect(cache.size).toBe(2); expect(cache.get('b')).toBeUndefined(); expect(cache.get('a')).toBeDefined();
    cache.clear(); expect(cache.size).toBe(0);
  });
  it('reuses a completed model on subsequent identical runs', () => {
    const analyzer = fixtureAnalyzer(), registry = new AnalyzerRegistry().register(analyzer), cache = new AnalysisModelCache();
    runMarketAnalysis(input(), { registry, cache });
    expect(runMarketAnalysis(input(), { registry, cache }).strategies[0].cacheHit).toBe(true);
    expect(analyzer.analyze).toHaveBeenCalledTimes(candles.length);
  });
  it('includes every candle field, including corrected earlier OHLC and volume', () => {
    const request = input(), original = analysisModelKey(request, request.strategies[0]);
    for (const field of ['time', 'open', 'high', 'low', 'close', 'volume'] as const) {
      const modified = structuredClone(request); (modified.candles as Candle[])[0][field] += 0.1;
      expect(analysisModelKey(modified, modified.strategies[0])).not.toBe(original);
    }
  });
  it('separates provider, instrument, timeframe, session settings, analyzer, and options', () => {
    const request = input(), key = analysisModelKey(request, request.strategies[0]);
    for (const selection of [{ ...request.selection, provider: 'forex' as const }, { ...request.selection, symbol: 'ETHUSDT' },
      { ...request.selection, timeframe: 'M5' as const }]) expect(analysisModelKey({ ...request, selection }, request.strategies[0])).not.toBe(key);
    expect(analysisModelKey({ ...request, sessions: { ...request.sessions, utcOffsetMinutes: request.sessions.utcOffsetMinutes + 60 } }, request.strategies[0])).not.toBe(key);
    expect(analysisModelKey(request, { ...request.strategies[0], analyzerId: 'smc' })).not.toBe(key);
    expect(analysisModelKey(request, { ...request.strategies[0], options: { rr: 3 } })).not.toBe(key);
  });
  it('ignores object-key order and strategy identity but preserves omitted plugin defaults', () => {
    const request = input();
    expect(analysisModelKey(request, { strategyId: 'a', analyzerId: 'fixture', options: { rr: 2, minGap: 1 } }))
      .toBe(analysisModelKey(request, { strategyId: 'b', analyzerId: 'fixture', options: { minGap: 1, rr: 2 } }));
    expect(analysisModelKey(request, request.strategies[0])).not.toBe(analysisModelKey(request,
      { ...request.strategies[0], options: { requireKillzone: false } }));
    expect(canonicalAnalysisValue({ x: undefined, y: 1 })).toBe(canonicalAnalysisValue({ y: 1 }));
  });
  it('runs all production analyzers against the full 500-bar UI window and reuses them', () => {
    const history = Array.from({ length: 500 }, (_, index) => {
      const open = 100 + Math.sin(index / 5) * 3, close = 100 + Math.sin((index + 1) / 5) * 3;
      return bar(index, { open, close, high: Math.max(open, close) + 0.2, low: Math.min(open, close) - 0.2 });
    });
    const request = input({ candles: history, strategies: ['snr', 'smc', 'ict'].map(analyzerId => ({ strategyId: analyzerId, analyzerId })) });
    const cache = new AnalysisModelCache();
    const first = runMarketAnalysis(request, { cache });
    expect(first.strategies.every(row => row.error === null && row.currentAnalysis?.asOf === history.at(-1)!.time)).toBe(true);
    const second = runMarketAnalysis(request, { cache });
    expect(second.strategies.every(row => row.cacheHit)).toBe(true);
    expect(second.strategies.map(row => row.currentAnalysis)).toEqual(first.strategies.map(row => row.currentAnalysis));
  });
});
