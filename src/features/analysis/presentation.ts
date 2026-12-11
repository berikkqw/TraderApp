import type { StrategyAnalysisResult } from '../../../shared/analysisEngine';
import type { AnalysisDirection } from '../../domain/strategyAnalyzer';

/** A fresh setup keeps its own cohort even when empty; unrelated trades must not fill it. */
export function historicalSummary(result: StrategyAnalysisResult | undefined) {
  if (!result || result.error) return null;
  if (result.selectedSignal) return result.stats ? { ...result.stats, scope: 'sameSetup' as const } : null;
  return result.overallStats ? { ...result.overallStats, sampleSize: result.overallStats.tradeCount, scope: 'allSetups' as const } : null;
}

/** The selected trade direction takes precedence over broader market structure. */
export function displayedDirection(result: StrategyAnalysisResult | undefined): AnalysisDirection {
  if (result?.selectedSignal) return result.selectedSignal.direction === 'buy' ? 'bullish' : 'bearish';
  return result?.currentAnalysis?.direction ?? 'neutral';
}
