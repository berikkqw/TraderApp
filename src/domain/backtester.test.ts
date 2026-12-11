import { describe, expect, it, vi } from 'vitest';
import { defaultSessionSettings } from '../../shared/archive.js';
import type { AnalysisResult, AnalysisSignal, AnalyzerOptions, Candle, StrategyAnalyzer } from './strategyAnalyzer.js';
import { MAX_BACKTEST_CANDLES, runBacktest, type BacktestOptions } from './backtester.js';

const start = 1_700_000_000;
function bars(rows: Partial<Omit<Candle, 'time'>>[]): Candle[] {
  return rows.map((row, index) => ({ time: start + index * 60, open: 100, high: 105, low: 95, close: 100, volume: 10, ...row }));
}
function signal(candles: readonly Candle[], overrides: Partial<AnalysisSignal> = {}): AnalysisSignal {
  const index = candles.length - 1;
  const entry = candles[index].close;
  const direction = overrides.direction ?? 'buy';
  const stopLoss = overrides.stopLoss ?? (direction === 'buy' ? entry - 10 : entry + 10);
  const takeProfit = direction === 'buy' ? entry + (entry - stopLoss) * 2 : entry - (stopLoss - entry) * 2;
  return { id: `signal-${index}`, analyzerId: 'mock', kind: 'fixture', direction,
    barIndex: index, time: candles[index].time, entry, stopLoss, takeProfit, score: 80, reason: 'Hand-crafted setup', ...overrides };
}
function analysis(candles: readonly Candle[], signals: AnalysisSignal[] = []): AnalysisResult {
  return { asOf: candles.at(-1)?.time ?? null, signals, overlays: [], score: signals[0]?.score ?? 0,
    direction: !signals.length ? 'neutral' : signals[0].direction === 'buy' ? 'bullish' : 'bearish' };
}
function scripted(emissions: Record<number, Partial<AnalysisSignal> | Partial<AnalysisSignal>[]> = { 0: {} }): StrategyAnalyzer {
  return { id: 'mock', name: 'Fixture', analyze(candles) {
    const emit = emissions[candles.length - 1];
    return analysis(candles, emit ? (Array.isArray(emit) ? emit : [emit]).map(row => signal(candles, row)) : []);
  } };
}
function alternating(outcomes: ('win' | 'loss')[]): { candles: Candle[]; analyzer: StrategyAnalyzer } {
  const rows: Partial<Candle>[] = [];
  const emissions: Record<number, Partial<AnalysisSignal>> = {};
  for (const result of outcomes) {
    emissions[rows.length] = {};
    rows.push({}, result === 'win' ? { high: 121, low: 95 } : { high: 105, low: 89 });
  }
  return { candles: bars(rows), analyzer: scripted(emissions) };
}

describe('bar-by-bar backtester execution', () => {
  it('has explicit empty-sample statistics and a zero equity baseline', () => {
    const analyzer = scripted();
    const spy = vi.spyOn(analyzer, 'analyze');
    expect(runBacktest(analyzer, [])).toMatchObject({
      trades: [], openPosition: null, pendingSignals: [], skippedSignals: [],
      equityCurve: [{ barIndex: -1, time: null, equityR: 0, drawdownR: 0, tradeCount: 0 }],
      stats: { tradeCount: 0, wins: 0, losses: 0, breakeven: 0, winRate: null, avgR: null,
        totalR: 0, profitFactor: null, profitFactorState: 'noMovement', maxDrawdownR: 0, ambiguousTrades: 0, confidence: 'low' },
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it('never creates a trade without a signal', () => {
    expect(runBacktest(scripted({}), bars([{}, { high: 150, low: 50 }, {}])).trades).toEqual([]);
  });

  it('fills a long at the NEXT open, never on the signal bar despite its wide wick', () => {
    const result = runBacktest(scripted(), bars([{ high: 150, low: 50 }, { high: 121, low: 95 }]));
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]).toEqual({ signalId: 'signal-0', direction: 'buy', signalBarIndex: 0,
      signalTime: start, entryBarIndex: 1, entryTime: start + 60, entry: 100,
      stopLoss: 90, takeProfit: 120, initialRisk: 10, exitBarIndex: 1, exitTime: start + 60,
      exit: 120, exitReason: 'takeProfit', ambiguous: false, grossR: 2, netR: 2 });
  });

  it('does not reuse the signal candle high or low when the next candle stays inside barriers', () => {
    const result = runBacktest(scripted(), bars([{ high: 150, low: 50 }, {}]));
    expect(result.trades).toEqual([]);
    expect(result.openPosition).toMatchObject({ entryBarIndex: 1, entry: 100, unrealizedGrossR: 0 });
  });

  it('simulates shorts symmetrically', () => {
    const result = runBacktest(scripted({ 0: { direction: 'sell' } }), bars([{}, { high: 105, low: 79 }]));
    expect(result.trades[0]).toMatchObject({ direction: 'sell', entry: 100, stopLoss: 110,
      takeProfit: 80, exit: 80, exitReason: 'takeProfit', grossR: 2 });
  });

  it('keeps the signal stop but recalculates the target and R denominator from the actual fill', () => {
    const result = runBacktest(scripted(), bars([{}, { open: 110, high: 151, low: 105, close: 140 }]));
    expect(result.trades[0]).toMatchObject({ entry: 110, stopLoss: 90, takeProfit: 150, initialRisk: 20, grossR: 2 });
  });

  it.each([
    ['buy', 80], ['buy', 90], ['sell', 110], ['sell', 120],
  ] as const)('skips a %s entry at %s when the next open invalidates its original stop', (direction, open) => {
    const candles = bars([{}, { open, high: open + 2, low: open - 2, close: open }]);
    const result = runBacktest(scripted({ 0: { direction } }), candles);
    expect(result.trades).toEqual([]);
    expect(result.openPosition).toBeNull();
    expect(result.skippedSignals).toEqual([{ signalId: 'signal-0', barIndex: 0, time: start, reason: 'gapInvalidStop' }]);
  });

  it('does not turn a skipped gap entry into a later stale fill', () => {
    const result = runBacktest(scripted(), bars([{}, { open: 80, high: 82, low: 78, close: 80 }, { high: 125 }]));
    expect(result.trades).toHaveLength(0);
    expect(result.openPosition).toBeNull();
    expect(result.pendingSignals).toEqual([]);
  });

  it('skips an unrepresentable positive target after a large short entry gap', () => {
    const result = runBacktest(scripted({ 0: { direction: 'sell' } }), bars([{}, { open: 5, high: 6, low: 4, close: 5 }]));
    expect(result.skippedSignals[0].reason).toBe('invalidFillArithmetic');
  });

  it('skips arithmetic overflow at the fill instead of returning infinity', () => {
    const result = runBacktest(scripted(), bars([{}, { open: 1e308, high: 1e308, low: 1e308, close: 1e308 }]));
    expect(result.skippedSignals[0].reason).toBe('invalidFillArithmetic');
    expect(result.stats.totalR).toBe(0);
  });

  it('skips a target rounded back to entry at sub-representable RR', () => {
    const result = runBacktest(scripted(), bars([{}, {}]), { rr: Number.MIN_VALUE });
    expect(result.skippedSignals[0].reason).toBe('invalidFillArithmetic');
  });

  it('explicit backtest RR overrides analyzer RR for both analysis and fills', () => {
    const analyzer = scripted();
    const spy = vi.spyOn(analyzer, 'analyze');
    const result = runBacktest(analyzer, bars([{}, { high: 111 }]), { rr: 1, analyzerOptions: { rr: 3 } });
    expect(spy.mock.calls[0][1]?.rr).toBe(1);
    expect(result.rr).toBe(1);
    expect(result.trades[0]).toMatchObject({ takeProfit: 110, grossR: 1 });
  });

  it('otherwise uses analyzerOptions RR, then defaults to 2', () => {
    expect(runBacktest(scripted(), bars([{}, { high: 131 }]), { analyzerOptions: { rr: 3 } }).trades[0].grossR).toBe(3);
    expect(runBacktest(scripted(), bars([{}, { high: 121 }])).trades[0].grossR).toBe(2);
  });

  it.each(['buy', 'sell'] as const)('uses the adverse opening gap on an existing %s position', direction => {
    const open = direction === 'buy' ? 80 : 120;
    const result = runBacktest(scripted({ 0: { direction } }), bars([{}, {}, { open, high: open + 5, low: open - 5, close: open }]));
    expect(result.trades[0]).toMatchObject({ exit: open, exitReason: 'gapStop', grossR: -2, ambiguous: false });
  });

  it.each(['buy', 'sell'] as const)('fills favorable %s target gaps at the target without price improvement', direction => {
    const open = direction === 'buy' ? 130 : 70;
    const target = direction === 'buy' ? 120 : 80;
    const result = runBacktest(scripted({ 0: { direction } }), bars([{}, {}, { open, high: open + 5, low: open - 5, close: open }]));
    expect(result.trades[0]).toMatchObject({ exit: target, exitReason: 'gapTarget', grossR: 2, ambiguous: false });
  });

  it.each(['buy', 'sell'] as const)('defaults an ambiguous %s bar to stop first and counts the uncertainty', direction => {
    const result = runBacktest(scripted({ 0: { direction } }), bars([{}, { high: 125, low: 75 }]));
    expect(result.trades[0]).toMatchObject({ exitReason: 'stopLoss', grossR: -1, ambiguous: true });
    expect(result.stats.ambiguousTrades).toBe(1);
  });

  it('supports an explicit alternative ambiguous-bar policy without concealing ambiguity', () => {
    const result = runBacktest(scripted(), bars([{}, { high: 125, low: 75 }]), { intrabarPolicy: 'targetFirst' });
    expect(result.trades[0]).toMatchObject({ exitReason: 'takeProfit', grossR: 2, ambiguous: true });
    expect(result.stats.ambiguousTrades).toBe(1);
  });

  it('knows that a gap print precedes both extremes of the bar', () => {
    const result = runBacktest(scripted(), bars([{}, {}, { open: 80, high: 125, low: 75 }]), { intrabarPolicy: 'targetFirst' });
    expect(result.trades[0]).toMatchObject({ exit: 80, exitReason: 'gapStop', grossR: -2, ambiguous: false });
  });

  it.each([
    ['buy', { low: 90 }, 'stopLoss', -1], ['buy', { high: 120 }, 'takeProfit', 2],
    ['sell', { high: 110 }, 'stopLoss', -1], ['sell', { low: 80 }, 'takeProfit', 2],
  ] as const)('counts exact %s %s barrier touches', (direction, row, exitReason, grossR) => {
    expect(runBacktest(scripted({ 0: { direction } }), bars([{}, row])).trades[0]).toMatchObject({ exitReason, grossR });
  });

  it('uses ordinary stop/target reasons when an opening print exactly equals the barrier', () => {
    const stop = runBacktest(scripted(), bars([{}, {}, { open: 90, high: 95, low: 85, close: 90 }]));
    const target = runBacktest(scripted(), bars([{}, {}, { open: 120, high: 125, low: 115, close: 120 }]));
    expect(stop.trades[0].exitReason).toBe('stopLoss');
    expect(target.trades[0].exitReason).toBe('takeProfit');
  });

  it('deducts fixed round-trip cost exactly once and classifies by net R', () => {
    const result = runBacktest(scripted(), bars([{}, {}, { high: 121 }]), { costR: 3 });
    expect(result.trades[0]).toMatchObject({ grossR: 2, netR: -1 });
    expect(result.stats).toMatchObject({ wins: 0, losses: 1, totalR: -1, profitFactor: 0, profitFactorState: 'finite' });
  });

  it('counts breakeven in the win-rate denominator', () => {
    const result = runBacktest(scripted(), bars([{}, { high: 111 }]), { rr: 1, costR: 1 });
    expect(result.stats).toMatchObject({ tradeCount: 1, wins: 0, losses: 0, breakeven: 1, winRate: 0,
      avgR: 0, totalR: 0, profitFactor: null, profitFactorState: 'noMovement' });
  });

  it('keeps an unfinished position separate from closed-trade statistics', () => {
    const result = runBacktest(scripted(), bars([{}, { close: 105 }]), { costR: 0.1 });
    expect(result.openPosition).toMatchObject({ lastPrice: 105, unrealizedGrossR: 0.5 });
    expect(result.trades).toEqual([]);
    expect(result.stats).toMatchObject({ tradeCount: 0, totalR: 0, maxDrawdownR: 0, winRate: null });
    expect(result.equityCurve).toHaveLength(1);
  });

  it('optionally closes unfinished positions at the final close and marks that assumption', () => {
    const result = runBacktest(scripted(), bars([{}, { close: 105 }]), { costR: 0.1, closeAtEnd: true });
    expect(result.openPosition).toBeNull();
    expect(result.trades[0]).toMatchObject({ exit: 105, exitReason: 'endOfData', grossR: 0.5, netR: 0.4 });
  });

  it('does not force-close a position twice after a final-bar barrier exit', () => {
    const result = runBacktest(scripted(), bars([{}, { high: 121 }]), { closeAtEnd: true });
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0].exitReason).toBe('takeProfit');
  });

  it('reports a last-bar setup as pending, never fills it from that candle', () => {
    const result = runBacktest(scripted(), bars([{ high: 150, low: 50 }]), { closeAtEnd: true });
    expect(result.pendingSignals).toHaveLength(1);
    expect(result.pendingSignals[0].id).toBe('signal-0');
    expect(result.trades).toEqual([]);
    expect(result.openPosition).toBeNull();
  });
});

describe('backtest signal arbitration and isolation', () => {
  it('skips opposing same-bar signals rather than using array order to pick a side', () => {
    const emit = [{ id: 'buy', direction: 'buy' as const, score: 100 }, { id: 'sell', direction: 'sell' as const, score: 1 }];
    const candles = bars([{}, { high: 150, low: 50 }]);
    const first = runBacktest(scripted({ 0: emit }), candles);
    const reversed = runBacktest(scripted({ 0: [...emit].reverse() }), candles);
    expect(first.trades).toEqual([]);
    expect(reversed.trades).toEqual([]);
    expect(first.skippedSignals.map(row => row.reason)).toEqual(['conflictingSignals', 'conflictingSignals']);
  });

  it('selects highest score, with stable lexicographic ID tie-breaking for same-direction signals', () => {
    const result = runBacktest(scripted({ 0: [{ id: 'z', score: 90 }, { id: 'a', score: 90 }, { id: 'low', score: 20 }] }), bars([{}, { high: 121 }]));
    expect(result.trades[0].signalId).toBe('a');
    expect(result.skippedSignals.map(row => [row.signalId, row.reason])).toEqual([['z', 'lowerPriority'], ['low', 'lowerPriority']]);
  });

  it('deduplicates IDs across calls even when a plugin republishes a current-bar version', () => {
    const result = runBacktest(scripted({ 0: { id: 'same' }, 1: { id: 'same' }, 2: { id: 'same' } }), bars([{}, { high: 121 }, { high: 121 }]));
    expect(result.trades).toHaveLength(1);
    expect(result.skippedSignals.map(row => row.reason)).toEqual(['duplicateSignal', 'duplicateSignal']);
  });

  it('does not pyramid or queue signals discovered while a position is open', () => {
    const result = runBacktest(scripted({ 0: {}, 1: {}, 2: { id: 'signal-1' } }), bars([{}, {}, { high: 121 }, { high: 121 }]));
    expect(result.trades).toHaveLength(1);
    expect(result.skippedSignals.map(row => row.reason)).toEqual(['positionOpen', 'duplicateSignal']);
    expect(result.openPosition).toBeNull();
  });

  it('can discover a fresh signal at the close of an exit bar, filling on the following open', () => {
    const result = runBacktest(scripted({ 0: {}, 1: {} }), bars([{}, { high: 121 }, { high: 121 }]));
    expect(result.trades.map(trade => [trade.signalBarIndex, trade.entryBarIndex, trade.exitBarIndex])).toEqual([[0, 1, 1], [1, 2, 2]]);
  });

  it('exposes only fresh chronological prefixes, never future prices or full input arrays', () => {
    const candles = bars([{}, { close: 103 }, { high: 999, close: 888 }]);
    const observed: number[][] = [];
    const analyzer: StrategyAnalyzer = { id: 'mock', name: 'Observer', analyze(prefix) {
      observed.push(prefix.map(bar => bar.close));
      expect(prefix).not.toBe(candles);
      expect(prefix.at(-1)).not.toBe(candles[prefix.length - 1]);
      expect(prefix[prefix.length]).toBeUndefined();
      return analysis(prefix);
    } };
    runBacktest(analyzer, candles);
    expect(observed).toEqual([[100], [100, 103], [100, 103, 888]]);
  });

  it('freezes candles, arrays, options, and nested session windows for every call', () => {
    const candles = bars([{}, {}]);
    const original = structuredClone(candles);
    const inputOptions: AnalyzerOptions = { sessions: structuredClone(defaultSessionSettings), swingLeft: 1 };
    const before = structuredClone(inputOptions);
    const refs: unknown[] = [];
    const analyzer: StrategyAnalyzer = { id: 'mock', name: 'Hostile', analyze(prefix, options) {
      expect(Object.isFrozen(prefix)).toBe(true);
      expect(Object.isFrozen(prefix[0])).toBe(true);
      expect(Object.isFrozen(options)).toBe(true);
      expect(Object.isFrozen(options?.sessions)).toBe(true);
      expect(Object.isFrozen(options?.sessions?.london)).toBe(true);
      expect(() => (prefix as Candle[]).push(candles[0])).toThrow();
      expect(() => { prefix[0].close = 1; }).toThrow();
      expect(() => { options!.rr = 99; }).toThrow();
      expect(() => { options!.sessions!.london.startMinute = 20; }).toThrow();
      expect(refs).not.toContain(options);
      expect(refs).not.toContain(options?.sessions);
      refs.push(options, options?.sessions);
      return analysis(prefix);
    } };
    runBacktest(analyzer, candles, { analyzerOptions: inputOptions });
    expect(candles).toEqual(original);
    expect(inputOptions).toEqual(before);
    expect(Object.isFrozen(inputOptions.sessions)).toBe(false);
  });

  it('does not inject generic defaults over analyzer-specific omitted options', () => {
    const analyzer: StrategyAnalyzer = { id: 'mock', name: 'Defaults', analyze(prefix, options) {
      expect(options).toEqual({ rr: 2 });
      expect(Object.hasOwn(options!, 'requireKillzone')).toBe(false);
      return analysis(prefix);
    } };
    runBacktest(analyzer, bars([{}]));
  });

  it('snapshots input data and options even if a hostile closure mutates originals', () => {
    const candles = bars([{}, { high: 121 }]);
    const options: BacktestOptions = { analyzerOptions: { sessions: structuredClone(defaultSessionSettings) } };
    const analyzer: StrategyAnalyzer = { id: 'mock', name: 'Closure', analyze(prefix, received) {
      expect(received!.sessions!.london.startMinute).toBe(defaultSessionSettings.london.startMinute);
      if (prefix.length === 1) {
        candles[1].high = 101;
        options.analyzerOptions!.sessions!.london.startMinute = 20;
        return analysis(prefix, [signal(prefix)]);
      }
      return analysis(prefix);
    } };
    expect(runBacktest(analyzer, candles, options).trades[0].netR).toBe(2);
  });

  it('copies plugin output so later mutations cannot rewrite an already pending setup', () => {
    let prior: AnalysisSignal | undefined;
    const analyzer: StrategyAnalyzer = { id: 'mock', name: 'Retained object', analyze(prefix) {
      if (prior) prior.id = 'changed';
      if (prefix.length > 1) return analysis(prefix);
      prior = signal(prefix);
      return analysis(prefix, [prior]);
    } };
    expect(runBacktest(analyzer, bars([{}, { high: 121 }])).trades[0].signalId).toBe('signal-0');
  });

  it('keeps completed trades and realized equity identical when future candles are appended', () => {
    const candles = bars([{}, { high: 121 }, {}, { low: 89 }]);
    const analyzer = scripted({ 0: {}, 2: {} });
    const short = runBacktest(analyzer, candles.slice(0, 3));
    const long = runBacktest(analyzer, candles);
    expect(short.pendingSignals[0].barIndex).toBe(2);
    expect(short.trades).toEqual(long.trades.filter(trade => trade.exitBarIndex < 3));
    expect(short.equityCurve).toEqual(long.equityCurve.filter(point => point.barIndex < 3));
    expect(long.trades[1].entryBarIndex).toBe(3);
  });

  it('propagates analyzer errors rather than treating failed analysis as no setup', () => {
    const analyzer: StrategyAnalyzer = { id: 'mock', name: 'Broken', analyze() { throw new Error('PLUGIN_FAILED'); } };
    expect(() => runBacktest(analyzer, bars([{}]))).toThrow('PLUGIN_FAILED');
  });

  it('captures the original analysis function for the duration of the run', () => {
    let calls = 0;
    const analyzer: StrategyAnalyzer = { id: 'mock', name: 'Function replacement', analyze(prefix) {
      calls++;
      analyzer.analyze = () => { throw new Error('Replacement must not execute'); };
      return analysis(prefix);
    } };
    runBacktest(analyzer, bars([{}, {}]));
    expect(calls).toBe(2);
  });

  it.each([
    { barIndex: 1 }, { time: start + 60 }, { entry: 101 }, { stopLoss: 110 }, { takeProfit: 80 },
    { score: 101 }, { analyzerId: 'somewhere-else' }, { id: '' }, { takeProfit: Infinity },
  ])('rejects invalid plugin signal %j at the boundary', override => {
    expect(() => runBacktest(scripted({ 0: override }), bars([{}, {}]))).toThrow('VALIDATION_ERROR');
  });

  it('rejects stale signal history instead of backdating execution', () => {
    const analyzer: StrategyAnalyzer = { id: 'mock', name: 'Stale', analyze(prefix) {
      return analysis(prefix, prefix.length === 2 ? [signal(prefix.slice(0, 1))] : []);
    } };
    expect(() => runBacktest(analyzer, bars([{}, {}]))).toThrow('VALIDATION_ERROR');
  });
});

describe('backtest statistics', () => {
  it('calculates R equity, drawdown, PF, and average from closed net returns', () => {
    const fixture = alternating(['win', 'loss', 'win', 'loss', 'loss']);
    const result = runBacktest(fixture.analyzer, fixture.candles);
    expect(result.trades.map(trade => trade.netR)).toEqual([2, -1, 2, -1, -1]);
    expect(result.equityCurve.map(point => point.equityR)).toEqual([0, 2, 1, 3, 2, 1]);
    expect(result.equityCurve.map(point => point.drawdownR)).toEqual([0, 0, 1, 0, 1, 2]);
    expect(result.stats).toMatchObject({ tradeCount: 5, wins: 2, losses: 3, breakeven: 0,
      winRate: 40, avgR: 0.2, totalR: 1, profitFactor: 4 / 3, profitFactorState: 'finite', maxDrawdownR: 2 });
  });

  it('includes the initial zero peak for a losing-first run', () => {
    const fixture = alternating(['loss', 'loss', 'win']);
    expect(runBacktest(fixture.analyzer, fixture.candles).stats.maxDrawdownR).toBe(2);
  });

  it('explicitly reports no losses instead of an infinite profit factor', () => {
    const result = runBacktest(scripted(), bars([{}, { high: 121 }]));
    expect(result.stats).toMatchObject({ profitFactor: null, profitFactorState: 'noLosses', winRate: 100, avgR: 2 });
  });

  it.each([[0, 'low'], [29, 'low'], [30, 'medium'], [100, 'medium'], [101, 'high']] as const)(
    'uses %s closed samples for the %s sample-size confidence level', (count, confidence) => {
      const fixture = alternating(Array.from({ length: count }, () => 'win'));
      const result = runBacktest(fixture.analyzer, fixture.candles);
      expect(result.stats.tradeCount).toBe(count);
      expect(result.stats.confidence).toBe(confidence);
    },
  );

  it('does not include pending or open trades in sample size confidence', () => {
    const fixture = alternating(Array.from({ length: 29 }, () => 'win'));
    const candles = [...fixture.candles, ...bars([{}, {}]).map((row, index) => ({ ...row, time: start + (58 + index) * 60 }))];
    const original = fixture.analyzer.analyze;
    fixture.analyzer.analyze = (prefix, options) => prefix.length === 59 ? analysis(prefix, [signal(prefix)]) : original(prefix, options);
    const result = runBacktest(fixture.analyzer, candles);
    expect(result.openPosition).not.toBeNull();
    expect(result.stats).toMatchObject({ tradeCount: 29, confidence: 'low' });
  });

  it('fails explicitly on cumulative arithmetic overflow', () => {
    const fixture = alternating(['loss', 'loss']);
    expect(() => runBacktest(fixture.analyzer, fixture.candles, { costR: Number.MAX_VALUE })).toThrow('STATS_OVERFLOW');
  });

  it('fails explicitly when an adverse gap return cannot be represented in R', () => {
    const tiny = Number.MIN_VALUE;
    const candles = bars([
      { open: tiny * 4, high: tiny * 5, low: tiny * 3, close: tiny * 4 },
      { open: tiny * 4, high: tiny * 5, low: tiny * 3, close: tiny * 4 },
      { open: 1e308, high: 1e308, low: 1e308, close: 1e308 },
    ]);
    expect(() => runBacktest(scripted({ 0: { direction: 'sell', stopLoss: tiny * 6, takeProfit: tiny * 2 } }), candles, { rr: 1 }))
      .toThrow('STATS_OVERFLOW');
  });
});

describe('backtest input validation', () => {
  it.each([
    { rr: 0 }, { rr: -1 }, { rr: 101 }, { rr: Infinity }, { rr: NaN }, { rr: null },
    { costR: -1 }, { costR: Infinity }, { costR: NaN }, { costR: null },
    { intrabarPolicy: 'random' }, { intrabarPolicy: null }, { closeAtEnd: 'yes' }, { closeAtEnd: null },
    { unknown: true }, { analyzerOptions: null }, { analyzerOptions: { swingRight: 0 } },
    { analyzerOptions: { rr: 0 } },
  ])('rejects malformed options %j', options => {
    expect(() => runBacktest(scripted(), [], options as BacktestOptions)).toThrow('VALIDATION_ERROR');
  });

  it.each([null, [], 'options'])('rejects non-record options %j', options => {
    expect(() => runBacktest(scripted(), [], options as unknown as BacktestOptions)).toThrow('VALIDATION_ERROR');
  });

  it.each([
    { time: start - 1 }, { time: start }, { high: 99 }, { low: 101 },
    { close: NaN }, { open: 0 }, { volume: -1 }, { time: start + 0.5 },
  ])('rejects malformed or unsorted candle data %j before simulation', override => {
    const candles = bars([{}, {}]);
    candles[1] = { ...candles[1], ...override };
    expect(() => runBacktest(scripted(), candles)).toThrow('VALIDATION_ERROR');
  });

  it('bounds the intentionally prefix-based replay workload', () => {
    const candles = bars(Array.from({ length: MAX_BACKTEST_CANDLES + 1 }, () => ({})));
    const analyzer = scripted();
    const spy = vi.spyOn(analyzer, 'analyze');
    expect(() => runBacktest(analyzer, candles)).toThrow('VALIDATION_ERROR');
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([null, {}, { id: '', analyze: () => ({}) }, { id: 'test', analyze: true },
    { ...scripted(), id: 'invalid ID' }, { ...scripted(), id: 'x'.repeat(81) },
    { ...scripted(), name: '' }, { ...scripted(), name: 'x'.repeat(101) },
  ])('rejects invalid analyzers %j', analyzer => {
    expect(() => runBacktest(analyzer as unknown as StrategyAnalyzer, [])).toThrow('VALIDATION_ERROR');
  });
});
