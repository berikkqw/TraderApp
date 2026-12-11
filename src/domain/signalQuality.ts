import type { StrategyAnalysisResult } from '../../shared/analysisEngine';

export const SIGNAL_ALERT_RULES = {
  minSampleSize: 30,
  minLosses: 5,
  minConfluenceScore: 70,
  minTargetEstimate: 60,
  minAverageR: 0.2,
  minProfitFactor: 1.2,
} as const;

export type SignalQualityReason = 'noSignal' | 'setupNotConfirmed' | 'smallSample' | 'fewLosses' | 'weakPattern' | 'lowEstimate' | 'negativeExpectancy' | 'lowProfitFactor';
export interface SignalQuality { alert: boolean; reasons: SignalQualityReason[] }

/** Conservative sound-alert gate. A detected pattern remains visible even when it fails this gate. */
export function signalQuality(row: StrategyAnalysisResult): SignalQuality {
  const signal = row.selectedSignal, stats = row.stats, estimate = row.estimate;
  if (!signal || row.error || !stats || !estimate) return { alert: false, reasons: ['noSignal'] };
  const reasons: SignalQualityReason[] = [];
  const confirmedSetup = row.analyzerId === 'trend' ? signal.kind === 'trend_pullback' : row.analyzerId === 'ict2' ? signal.kind === 'po3_retest' : row.analyzerId === 'snr' ? signal.kind === 'retest'
    : row.analyzerId === 'smc' || row.analyzerId === 'ict' ? ['choch', 'liquidity_sweep_high', 'liquidity_sweep_low'].includes(signal.kind)
      : false;
  if (!confirmedSetup) reasons.push('setupNotConfirmed');
  if (stats.sampleSize < SIGNAL_ALERT_RULES.minSampleSize) reasons.push('smallSample');
  // A no-loss or almost no-loss sample produces unstable, overconfident percentages.
  if (stats.losses < SIGNAL_ALERT_RULES.minLosses) reasons.push('fewLosses');
  if (signal.score < SIGNAL_ALERT_RULES.minConfluenceScore) reasons.push('weakPattern');
  if (estimate.target < SIGNAL_ALERT_RULES.minTargetEstimate) reasons.push('lowEstimate');
  if ((stats.avgR ?? -Infinity) < SIGNAL_ALERT_RULES.minAverageR) reasons.push('negativeExpectancy');
  if (stats.profitFactorState !== 'finite' || (stats.profitFactor ?? 0) < SIGNAL_ALERT_RULES.minProfitFactor) reasons.push('lowProfitFactor');
  return { alert: reasons.length === 0, reasons };
}

/** SMC and ICT share one structure engine. The same event is one piece of evidence, not two confirmations. */
export function correlatedSignalKey(row: StrategyAnalysisResult): string | null {
  const signal = row.selectedSignal;
  if (!signal) return null;
  const family = row.analyzerId === 'smc' || row.analyzerId === 'ict' ? 'structure' : row.analyzerId;
  return [family, signal.time, signal.kind, signal.direction, signal.entry, signal.stopLoss, signal.takeProfit].join(':');
}

