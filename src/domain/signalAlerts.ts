import type { AnalysisRunResult, StrategyAnalysisResult } from '../../shared/analysisEngine';
import { timeframeSeconds } from '../../shared/charts';
import { correlatedSignalKey, signalQuality } from './signalQuality';

/** One detector per watch card. First snapshot is a silent baseline. */
export class SignalAlertTracker {
  private initialized = false;
  private seen = new Set<string>();
  collect(result: AnalysisRunResult, nowSeconds: number): StrategyAnalysisResult[] {
    const fresh: StrategyAnalysisResult[] = [];
    const step = timeframeSeconds[result.selection.timeframe];
    const correlated = new Set<string>();
    // ICT is evaluated first because its session gate is stricter than plain SMC.
    const rows = [...result.strategies].sort((a, b) => Number(b.analyzerId === 'ict') - Number(a.analyzerId === 'ict'));
    for (const row of rows) {
      const signal = row.selectedSignal;
      if (!signal || row.error) continue;
      const key = [row.strategyId, row.analyzerId, signal.time, signal.kind, signal.direction].join(':');
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      const closedAt = signal.time + step;
      const correlatedKey = correlatedSignalKey(row);
      if (this.initialized && signal.time === result.asOf && closedAt <= nowSeconds
        && nowSeconds - closedAt <= Math.max(120, Math.min(step, 300)) && signalQuality(row).alert
        && correlatedKey && !correlated.has(correlatedKey)) {
        correlated.add(correlatedKey); fresh.push(row);
      }
    }
    this.initialized = true;
    if (this.seen.size > 1000) this.seen = new Set([...this.seen].slice(-500));
    return fresh;
  }
}
