import { describe, expect, it } from 'vitest';
import type { StrategyAnalysisResult } from '../../shared/analysisEngine';
import { correlatedSignalKey, SIGNAL_ALERT_RULES, signalQuality } from './signalQuality';

function row(changes: Partial<StrategyAnalysisResult> = {}): StrategyAnalysisResult {
  return { strategyId: 'a', analyzerId: 'smc', currentAnalysis: null,
    selectedSignal: { id: 's', analyzerId: 'smc', kind: 'choch', direction: 'buy', time: 10, barIndex: 1, entry: 100, stopLoss: 90, takeProfit: 120, score: 75, reason: 'fixture' },
    stats: { sampleSize: 40, wins: 28, losses: 12, breakeven: 0, winRate: 70, avgR: .4, totalR: 16,
      profitFactor: 1.8, profitFactorState: 'finite', confidence: 'medium', maxDrawdownR: 4, ambiguousTrades: 0 },
    overallStats: null, estimate: { up: 68, down: 32, target: 68, confluenceScore: 75, sampleSize: 40, confidence: 'medium', priorWeight: 2 },
    cacheHit: false, error: null, ...changes };
}

describe('conservative signal sound gate', () => {
  it('accepts evidence only after every threshold', () => expect(signalQuality(row())).toEqual({ alert: true, reasons: [] }));
  it.each([
    ['smallSample', (value: StrategyAnalysisResult) => value.stats!.sampleSize = SIGNAL_ALERT_RULES.minSampleSize - 1],
    ['fewLosses', (value: StrategyAnalysisResult) => value.stats!.losses = SIGNAL_ALERT_RULES.minLosses - 1],
    ['weakPattern', (value: StrategyAnalysisResult) => value.selectedSignal!.score = SIGNAL_ALERT_RULES.minConfluenceScore - 1],
    ['lowEstimate', (value: StrategyAnalysisResult) => value.estimate!.target = SIGNAL_ALERT_RULES.minTargetEstimate - 1],
    ['negativeExpectancy', (value: StrategyAnalysisResult) => value.stats!.avgR = SIGNAL_ALERT_RULES.minAverageR - .01],
    ['lowProfitFactor', (value: StrategyAnalysisResult) => value.stats!.profitFactor = SIGNAL_ALERT_RULES.minProfitFactor - .01],
  ] as const)('rejects %s evidence', (reason, change) => { const value = row(); change(value); expect(signalQuality(value)).toMatchObject({ alert: false, reasons: [reason] }); });
  it('keeps raw BOS and SNR breakout patterns silent until stronger confirmation', () => {
    const smc = row(); smc.selectedSignal!.kind = 'bos';
    const snr = row({ analyzerId: 'snr' }); snr.selectedSignal = { ...snr.selectedSignal!, analyzerId: 'snr', kind: 'breakout' };
    expect(signalQuality(smc).reasons).toContain('setupNotConfirmed');
    expect(signalQuality(snr).reasons).toContain('setupNotConfirmed');
    snr.selectedSignal.kind = 'retest'; expect(signalQuality(snr).alert).toBe(true);
  });
  it('rejects a suspicious no-loss cohort', () => { const value = row(); value.stats!.losses = 0; value.stats!.profitFactorState = 'noLosses'; value.stats!.profitFactor = null; expect(signalQuality(value).alert).toBe(false); });
  it('treats identical SMC and ICT geometry as correlated', () => {
    const smc = row(), ict = row({ analyzerId: 'ict' });
    expect(correlatedSignalKey(smc)).toBe(correlatedSignalKey(ict));
    expect(correlatedSignalKey(row({ analyzerId: 'snr' }))).not.toBe(correlatedSignalKey(smc));
  });
});
