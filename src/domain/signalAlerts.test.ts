import { describe, expect, it } from 'vitest';
import { SignalAlertTracker } from './signalAlerts';
import type { AnalysisRunResult, StrategyAnalysisResult } from '../../shared/analysisEngine';
function snapshot(time: number, direction: 'buy' | 'sell' = 'buy'): AnalysisRunResult {
  const row: StrategyAnalysisResult = { strategyId: 'a', analyzerId: 'smc', currentAnalysis: null,
    selectedSignal: { id: String(time), analyzerId: 'smc', kind: 'choch', direction, time, barIndex: 10, entry: 100, stopLoss: 90, takeProfit: 120, score: 70, reason: 'fixture' },
    stats: { sampleSize: 40, wins: 30, losses: 10, breakeven: 0, winRate: 75, avgR: .5, totalR: 20,
      profitFactor: 2, profitFactorState: 'finite', confidence: 'medium', maxDrawdownR: 3, ambiguousTrades: 0 },
    overallStats: null, estimate: { up: direction === 'buy' ? 70 : 30, down: direction === 'sell' ? 70 : 30,
      target: 70, confluenceScore: 70, sampleSize: 40, confidence: 'medium', priorWeight: 2 }, cacheHit: false, error: null };
  return { selection: { provider: 'binance', symbol: 'BTCUSDT', timeframe: 'M1' }, asOf: time, candleCount: 100, strategies: [row], bestStrategyId: null };
}
describe('closed-candle signal alerts', () => {
  it('silences the initial snapshot and alerts once on the next close', () => {
    const tracker = new SignalAlertTracker();
    expect(tracker.collect(snapshot(60), 120)).toEqual([]);
    expect(tracker.collect(snapshot(120), 180)).toHaveLength(1);
    expect(tracker.collect(snapshot(120), 181)).toEqual([]);
  });
  it('does not alert on replayed history after a long disconnect', () => {
    const tracker = new SignalAlertTracker(); tracker.collect(snapshot(60), 120);
    expect(tracker.collect(snapshot(120), 1000)).toEqual([]);
  });
  it('rejects future/unclosed bars and signals on older bars', () => {
    const tracker = new SignalAlertTracker(); tracker.collect(snapshot(60), 120);
    expect(tracker.collect(snapshot(120), 179)).toEqual([]);
    expect(tracker.collect({ ...snapshot(180), asOf: 240 }, 300)).toEqual([]);
  });
  it('keeps independent strategies and directions distinct', () => {
    const tracker = new SignalAlertTracker(); tracker.collect(snapshot(60), 120);
    const next = snapshot(120); next.strategies.push({ ...structuredClone(next.strategies[0]), strategyId: 'b', analyzerId: 'snr',
      selectedSignal: { ...next.strategies[0].selectedSignal!, analyzerId: 'snr', kind: 'retest', stopLoss: 91, takeProfit: 118 } });
    expect(tracker.collect(next, 180)).toHaveLength(2);
    expect(tracker.collect(next, 181)).toHaveLength(0);
    expect(tracker.collect(snapshot(180, 'sell'), 240)).toHaveLength(1);
  });
  it('collapses the same SMC/ICT event into one alert', () => {
    const tracker = new SignalAlertTracker(); tracker.collect(snapshot(60), 120);
    const next = snapshot(120);
    next.strategies.push({ ...structuredClone(next.strategies[0]), strategyId: 'ict', analyzerId: 'ict',
      selectedSignal: { ...next.strategies[0].selectedSignal!, analyzerId: 'ict' } });
    const alert = tracker.collect(next, 180);
    expect(alert).toHaveLength(1);
    expect(alert[0].analyzerId).toBe('ict');
  });
  it('keeps weak evidence visible to analysis but silent', () => {
    const tracker = new SignalAlertTracker(); tracker.collect(snapshot(60), 120);
    const next = snapshot(120); next.strategies[0].stats!.sampleSize = 12;
    expect(tracker.collect(next, 180)).toEqual([]);
  });
  it('ignores failed analyzers and empty signals', () => {
    const tracker = new SignalAlertTracker(); tracker.collect(snapshot(60), 120);
    const next = snapshot(120); next.strategies[0].error = 'ANALYSIS_FAILED';
    expect(tracker.collect(next, 180)).toEqual([]);
    next.strategies[0].error = null; next.strategies[0].selectedSignal = null;
    expect(tracker.collect(next, 180)).toEqual([]);
  });
});
