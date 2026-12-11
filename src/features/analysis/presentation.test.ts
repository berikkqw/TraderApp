import { describe, expect, it } from 'vitest';
import type { StrategyAnalysisResult } from '../../../shared/analysisEngine';
import { displayedDirection, historicalSummary } from './presentation';

function model(): StrategyAnalysisResult {
  return {
    strategyId: 'strategy-1', analyzerId: 'smc', error: null, cacheHit: false,
    currentAnalysis: { asOf: 1000, signals: [], overlays: [], score: 40, direction: 'bullish' },
    selectedSignal: null, stats: null, estimate: null,
    overallStats: { tradeCount: 40, wins: 20, losses: 20, breakeven: 0, winRate: 50, avgR: 0.5, totalR: 20,
      profitFactor: 2, profitFactorState: 'finite', maxDrawdownR: 3, ambiguousTrades: 0, confidence: 'medium' },
  };
}
const signal = { id: 'sweep', analyzerId: 'smc', kind: 'liquidity_sweep_high', direction: 'sell' as const,
  barIndex: 0, time: 1000, entry: 10, stopLoss: 11, takeProfit: 8, score: 75, reason: 'Sweep' };

describe('analysis presentation cohorts', () => {
  it('shows historical model performance with explicit all-setups scope without a current signal', () => {
    expect(historicalSummary(model())).toMatchObject({ scope: 'allSetups', sampleSize: 40, winRate: 50, confidence: 'medium' });
  });
  it('never fills an empty current cohort with unrelated historical trades', () => {
    const value = model(); value.selectedSignal = signal;
    value.stats = { sampleSize: 0, wins: 0, losses: 0, breakeven: 0, winRate: null, avgR: null, totalR: 0, profitFactor: null,
      profitFactorState: 'noMovement', maxDrawdownR: 0, ambiguousTrades: 0, confidence: 'low' };
    expect(historicalSummary(value)).toMatchObject({ scope: 'sameSetup', sampleSize: 0, winRate: null, confidence: 'low' });
  });
  it('does not substitute overall statistics for a missing current cohort', () => {
    const value = model(); value.selectedSignal = signal;
    expect(historicalSummary(value)).toBeNull();
  });
  it('returns no performance when a model fails or is unavailable', () => {
    expect(historicalSummary(undefined)).toBeNull();
    expect(historicalSummary({ ...model(), error: 'ANALYSIS_FAILED' })).toBeNull();
  });
  it('uses current trade direction even when it opposes broader structure', () => {
    expect(displayedDirection({ ...model(), selectedSignal: signal })).toBe('bearish');
    expect(displayedDirection({ ...model(), selectedSignal: { ...signal, direction: 'buy' } })).toBe('bullish');
    expect(displayedDirection(model())).toBe('bullish');
    expect(displayedDirection(undefined)).toBe('neutral');
  });
});
