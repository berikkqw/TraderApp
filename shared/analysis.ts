import type { SessionSettings } from './archive.js';
import type { StrategySummary } from './strategies.js';

export const analysisAnalyzerIds = ['snr', 'smc', 'ict', 'ict2', 'trend'] as const;
export type AnalysisAnalyzerId = typeof analysisAnalyzerIds[number];
export interface StrategyAnalysisConfig {
  strategyId: string;
  analyzerId: AnalysisAnalyzerId | null;
  /** Optimistic concurrency token; zero denotes no explicit configuration yet. */
  revision: number;
}
export interface AnalysisConfigureRequest {
  strategyId: string;
  analyzerId: AnalysisAnalyzerId | null;
  expectedRevision: number;
}
export interface AnalysisContext {
  strategies: { strategy: StrategySummary; config: StrategyAnalysisConfig }[];
  sessions: SessionSettings;
}
export type AnalysisConfigError = 'VALIDATION_ERROR' | 'STRATEGY_NOT_FOUND' | 'ANALYSIS_CONFIG_CONFLICT' | 'ANALYSIS_CONFIG_FAILED';
export type AnalysisConfigResult<T> = { ok: true; value: T } | { ok: false; error: AnalysisConfigError };
