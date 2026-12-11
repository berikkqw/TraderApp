import type { SessionSettings } from './archive.js';
import type { Candle, MarketSelection } from './charts.js';
import type { AnalysisResult, AnalysisSignal, AnalyzerOptions } from '../src/domain/strategyAnalyzer.js';
import type { BacktestConfidence, BacktestStats } from '../src/domain/backtester.js';

/** Bump when analyzer, execution, cohort, or estimate semantics change. */
export const ANALYSIS_ENGINE_VERSION = '2';
export const MAX_ASSISTANT_CANDLES = 1_000;
export const MIN_BEST_STRATEGY_SAMPLES = 30;
export interface AnalysisStrategyInput { strategyId: string; analyzerId: string; options?: AnalyzerOptions }
export interface AnalysisRunInput {
  selection: MarketSelection;
  /** Completed candles only, in ascending time order. Never include the forming bar. */
  candles: readonly Candle[];
  sessions: SessionSettings;
  strategies: readonly AnalysisStrategyInput[];
}
export interface AnalysisSetupStats {
  sampleSize: number; wins: number; losses: number; breakeven: number;
  winRate: number | null; avgR: number | null; totalR: number;
  profitFactor: number | null;
  profitFactorState: 'finite' | 'noLosses' | 'noMovement';
  confidence: BacktestConfidence; maxDrawdownR: number; ambiguousTrades: number;
}
/** Percentages (0..100), conditional on the selected signal's barriers. This is
 * a smoothed historical target-before-stop estimate, not a calibrated forecast.
 * target = 100 * (targetWins + 2 * (0.5 + 0.5 * score / 100)) / (sampleSize + 2).
 * For sell setups down=target; for buy setups up=target. */
export interface DirectionalEstimate {
  up: number; down: number; target: number; confluenceScore: number;
  sampleSize: number; confidence: BacktestConfidence; priorWeight: 2;
}
export interface AnalysisModelResult {
  currentAnalysis: AnalysisResult;
  selectedSignal: AnalysisSignal | null;
  /** Same signal kind AND direction, under identical analyzer options and data. */
  stats: AnalysisSetupStats | null;
  overallStats: BacktestStats;
  estimate: DirectionalEstimate | null;
}
export interface StrategyAnalysisResult {
  strategyId: string; analyzerId: string;
  currentAnalysis: AnalysisResult | null; selectedSignal: AnalysisSignal | null;
  stats: AnalysisSetupStats | null; overallStats: BacktestStats | null;
  estimate: DirectionalEstimate | null; cacheHit: boolean; error: string | null;
}
export interface AnalysisRunResult {
  selection: MarketSelection; asOf: number | null; candleCount: number;
  strategies: StrategyAnalysisResult[]; bestStrategyId: string | null;
}
export interface CachedAnalysisModel { key: string; model: AnalysisModelResult }
/** Bounded model cache shared by worker replay and renderer job scheduling. */
export class AnalysisModelCache {
  private readonly values = new Map<string, AnalysisModelResult>();
  constructor(readonly capacity = 24) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 100) throw new Error('VALIDATION_ERROR');
  }
  get size(): number { return this.values.size; }
  get(key: string): AnalysisModelResult | undefined {
    const value = this.values.get(key);
    if (!value) return undefined;
    this.values.delete(key); this.values.set(key, value);
    return structuredClone(value);
  }
  set(key: string, value: AnalysisModelResult): void {
    this.values.delete(key); this.values.set(key, structuredClone(value));
    while (this.values.size > this.capacity) this.values.delete(this.values.keys().next().value!);
  }
  seed(entries: readonly CachedAnalysisModel[]): void { for (const entry of entries) this.set(entry.key, entry.model); }
  clear(): void { this.values.clear(); }
}
export interface AnalysisProgress { completed: number; total: number }
export interface AnalysisWorkerRequest {
  jobId: number; input: AnalysisRunInput; cached: CachedAnalysisModel[];
}
export type AnalysisWorkerResponse =
  | { jobId: number; type: 'progress'; progress: AnalysisProgress; cached?: CachedAnalysisModel }
  | { jobId: number; type: 'result'; result: AnalysisRunResult }
  | { jobId: number; type: 'error'; error: string };

/** Full content keys avoid hash collisions and stale hits after historical data
 * corrections. Object-key order is irrelevant; array/candle order is significant. */
export function canonicalAnalysisValue(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    const serialized = JSON.stringify(value);
    return serialized === undefined ? 'null' : serialized;
  }
  if (Array.isArray(value)) return `[${value.map(canonicalAnalysisValue).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).filter(key => record[key] !== undefined).sort()
    .map(key => `${JSON.stringify(key)}:${canonicalAnalysisValue(record[key])}`).join(',')}}`;
}
/** strategyId is intentionally absent: clones of an identical model share work. */
export function analysisModelKey(input: AnalysisRunInput, strategy: AnalysisStrategyInput): string {
  return canonicalAnalysisValue({ version: ANALYSIS_ENGINE_VERSION, selection: input.selection,
    candles: input.candles, analyzerId: strategy.analyzerId, options: { ...strategy.options, sessions: input.sessions },
    simulation: { costR: 0, intrabarPolicy: 'stopFirst', closeAtEnd: false } });
}
