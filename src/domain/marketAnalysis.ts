import { chartTimeframes } from '../../shared/charts.js';
import { AnalysisModelCache, analysisModelKey, MAX_ASSISTANT_CANDLES, MIN_BEST_STRATEGY_SAMPLES } from '../../shared/analysisEngine.js';
import type { AnalysisModelResult, AnalysisRunInput, AnalysisRunResult, AnalysisSetupStats, AnalysisStrategyInput,
  CachedAnalysisModel, DirectionalEstimate, StrategyAnalysisResult } from '../../shared/analysisEngine.js';
import { createAnalyzerRegistry, type AnalyzerRegistry } from './analyzerRegistry.js';
import { snapshotAnalyzerOptions, validateCandles } from './analysisPrimitives.js';
import { runBacktest, type BacktestConfidence, type BacktestTrade } from './backtester.js';
import type { AnalysisResult, AnalysisSignal, SignalDirection, StrategyAnalyzer } from './strategyAnalyzer.js';
import { validateSessionSettings } from './tradeSessions.js';

export { AnalysisModelCache } from '../../shared/analysisEngine.js';

export function sampleConfidence(count: number): BacktestConfidence {
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('VALIDATION_ERROR');
  return count < 30 ? 'low' : count <= 100 ? 'medium' : 'high';
}

class StableSum {
  private sum = 0;
  private correction = 0;
  add(value: number): number {
    const next = this.sum + value;
    this.correction += Math.abs(this.sum) >= Math.abs(value) ? (this.sum - next) + value : (value - next) + this.sum;
    this.sum = next;
    const total = this.sum + this.correction;
    if (!Number.isFinite(total)) throw new Error('STATS_OVERFLOW');
    return total;
  }
}

/** Only completed target/stop outcomes count. No unrealized or forced-end exits. */
export function summarizeSetup(trades: readonly BacktestTrade[]): AnalysisSetupStats {
  let wins = 0, losses = 0, breakeven = 0, profit = 0, loss = 0, totalR = 0, peak = 0, drawdown = 0, ambiguousTrades = 0;
  const profitSum = new StableSum(), lossSum = new StableSum(), equitySum = new StableSum();
  for (const trade of trades) {
    if (!Number.isFinite(trade.netR) || trade.exitReason === 'endOfData') throw new Error('VALIDATION_ERROR');
    if (trade.netR > 0) { wins++; profit = profitSum.add(trade.netR); }
    else if (trade.netR < 0) { losses++; loss = lossSum.add(-trade.netR); }
    else breakeven++;
    totalR = equitySum.add(trade.netR);
    peak = Math.max(peak, totalR);
    drawdown = Math.max(drawdown, peak - totalR);
    if (trade.ambiguous) ambiguousTrades++;
  }
  if (![profit, loss, totalR, peak, drawdown].every(Number.isFinite)) throw new Error('STATS_OVERFLOW');
  const sampleSize = trades.length;
  const profitFactor = loss ? profit / loss : null;
  if (profitFactor !== null && !Number.isFinite(profitFactor)) throw new Error('STATS_OVERFLOW');
  return { sampleSize, wins, losses, breakeven, winRate: sampleSize ? 100 * wins / sampleSize : null,
    avgR: sampleSize ? totalR / sampleSize : null, totalR,
    profitFactor, profitFactorState: loss ? 'finite' : profit ? 'noLosses' : 'noMovement',
    confidence: sampleConfidence(sampleSize), maxDrawdownR: drawdown, ambiguousTrades };
}

export function estimateDirection(signal: AnalysisSignal | null, stats: AnalysisSetupStats | null): DirectionalEstimate | null {
  if (!signal || !stats || stats.sampleSize === 0) return null;
  if (!Number.isFinite(signal.score) || signal.score < 0 || signal.score > 100
    || !['buy', 'sell'].includes(signal.direction) || !Number.isSafeInteger(stats.sampleSize) || stats.sampleSize < 0
    || !Number.isSafeInteger(stats.wins) || stats.wins < 0 || stats.wins > stats.sampleSize) throw new Error('VALIDATION_ERROR');
  const target = 100 * (stats.wins + 2 * (0.5 + 0.5 * signal.score / 100)) / (stats.sampleSize + 2);
  const up = signal.direction === 'buy' ? target : 100 - target;
  return { up, down: 100 - up, target, confluenceScore: signal.score,
    sampleSize: stats.sampleSize, confidence: sampleConfidence(stats.sampleSize), priorWeight: 2 };
}

/** Match the engine's signal priority; contradictory fresh signals yield no call. */
export function selectCurrentSignal(signals: readonly AnalysisSignal[]): AnalysisSignal | null {
  if (new Set(signals.map(signal => signal.direction)).size !== 1) return null;
  return [...signals].sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0] ?? null;
}

function factor(stats: AnalysisSetupStats): number {
  return stats.profitFactorState === 'noLosses' ? Infinity : stats.profitFactor ?? 0;
}
function compare(a: StrategyAnalysisResult, b: StrategyAnalysisResult): number {
  const left = a.stats!, right = b.stats!;
  if (left.avgR !== right.avgR) return (right.avgR ?? 0) - (left.avgR ?? 0);
  const leftFactor = factor(left), rightFactor = factor(right);
  if (leftFactor !== rightFactor) return leftFactor > rightFactor ? -1 : 1;
  return (right.winRate ?? 0) - (left.winRate ?? 0);
}
/** No winner below the sample floor, at nonpositive expectancy, or on a true tie. */
export function bestStrategyId(results: readonly StrategyAnalysisResult[]): string | null {
  const eligible = results.filter(result => !result.error && result.selectedSignal && result.estimate && result.stats
    && result.stats.sampleSize >= MIN_BEST_STRATEGY_SAMPLES && (result.stats.avgR ?? 0) > 0).sort(compare);
  if (!eligible.length || eligible.length > 1 && compare(eligible[0], eligible[1]) === 0) return null;
  return eligible[0].strategyId;
}

function validateInput(input: AnalysisRunInput): void {
  if (!input || !input.selection || !['binance', 'forex'].includes(input.selection.provider)
    || typeof input.selection.symbol !== 'string' || !/^[A-Za-z0-9._-]{1,40}$/.test(input.selection.symbol)
    || !chartTimeframes.includes(input.selection.timeframe) || !Array.isArray(input.strategies)
    || input.strategies.length > 1_000
    || input.strategies.some(strategy => !strategy || typeof strategy.strategyId !== 'string' || !strategy.strategyId || strategy.strategyId.length > 100)
    || new Set(input.strategies.map(strategy => strategy.strategyId)).size !== input.strategies.length) {
    throw new Error('VALIDATION_ERROR');
  }
  validateCandles(input.candles);
  if (input.candles.length > MAX_ASSISTANT_CANDLES) throw new Error('VALIDATION_ERROR');
  validateSessionSettings(input.sessions);
}

function analyzeModel(input: AnalysisRunInput, strategy: AnalysisStrategyInput, registry: AnalyzerRegistry): AnalysisModelResult {
  const analyzer = registry.get(strategy.analyzerId);
  const options = snapshotAnalyzerOptions({ ...strategy.options, sessions: input.sessions });
  const setups = new Map<string, { kind: string; direction: SignalDirection }>();
  let currentAnalysis: AnalysisResult = { asOf: null, signals: [], overlays: [], score: 0, direction: 'neutral' };
  const recordingAnalyzer: StrategyAnalyzer = {
    id: analyzer.id, name: analyzer.name,
    analyze(candles, config) {
      const result = analyzer.analyze(candles, config);
      for (const signal of result.signals) setups.set(`${signal.barIndex}:${signal.id}`, { kind: signal.kind, direction: signal.direction });
      currentAnalysis = result;
      return result;
    },
  };
  const backtest = runBacktest(recordingAnalyzer, input.candles, { analyzerOptions: options,
    costR: 0, closeAtEnd: false, intrabarPolicy: 'stopFirst' });
  const selectedSignal = selectCurrentSignal(currentAnalysis.signals);
  const cohort = selectedSignal ? backtest.trades.filter(trade => {
    const setup = setups.get(`${trade.signalBarIndex}:${trade.signalId}`);
    return setup?.kind === selectedSignal.kind && setup.direction === selectedSignal.direction;
  }) : null;
  const stats = cohort ? summarizeSetup(cohort) : null;
  return { currentAnalysis, selectedSignal, stats, overallStats: backtest.stats, estimate: estimateDirection(selectedSignal, stats) };
}

export interface AnalysisRunOptions {
  registry?: AnalyzerRegistry; cache?: AnalysisModelCache;
  onProgress?: (completed: number, total: number, cached?: CachedAnalysisModel) => void;
}
/** Pure synchronous work designed to run in a Web Worker. The replay sees only
 * closed prefixes. Current signal kind+direction select a same-model cohort;
 * unrelated setups, open positions, and future outcomes cannot inflate its n. */
export function runMarketAnalysis(input: AnalysisRunInput, options: AnalysisRunOptions = {}): AnalysisRunResult {
  validateInput(input);
  const registry = options.registry ?? createAnalyzerRegistry();
  const cache = options.cache ?? new AnalysisModelCache();
  const results: StrategyAnalysisResult[] = [];
  for (const strategy of input.strategies) {
    let cached: CachedAnalysisModel | undefined;
    try {
      // Validate even on cache hits; invalid numeric options cannot alias JSON null.
      if (strategy.options !== undefined) snapshotAnalyzerOptions(strategy.options);
      snapshotAnalyzerOptions({ ...strategy.options, sessions: input.sessions });
      registry.get(strategy.analyzerId);
      const key = analysisModelKey(input, strategy);
      const hit = cache.get(key);
      const model = hit ?? analyzeModel(input, strategy, registry);
      if (!hit) cache.set(key, model);
      cached = { key, model };
      results.push({ ...structuredClone(model), strategyId: strategy.strategyId, analyzerId: strategy.analyzerId,
        cacheHit: Boolean(hit), error: null });
    } catch (error) {
      const code = error instanceof Error && ['ANALYZER_NOT_FOUND', 'VALIDATION_ERROR', 'STATS_OVERFLOW'].includes(error.message)
        ? error.message : 'ANALYSIS_FAILED';
      results.push({ strategyId: strategy.strategyId, analyzerId: strategy.analyzerId, currentAnalysis: null,
        selectedSignal: null, stats: null, overallStats: null, estimate: null, cacheHit: false, error: code });
    }
    options.onProgress?.(results.length, input.strategies.length, cached);
  }
  return { selection: { ...input.selection }, asOf: input.candles.at(-1)?.time ?? null,
    candleCount: input.candles.length, strategies: results, bestStrategyId: bestStrategyId(results) };
}
