import type { SessionSettings } from '../../shared/archive.js';
import type { StrategyAnalysisResult } from '../../shared/analysisEngine.js';
import { timeframeSeconds, type Candle } from '../../shared/charts.js';
import { EntrySequenceTracker, type EntryProgress } from './entrySequence.js';

export type HierarchyStatus = 'data' | 'direction' | 'zone' | 'ready';
export function ict2HierarchyGate(h4: StrategyAnalysisResult | undefined, h1: StrategyAnalysisResult | undefined,
  m15: readonly StrategyAnalysisResult[], candles: readonly Candle[], now: number, live: boolean) {
  const fresh = (r: StrategyAnalysisResult | undefined, step: number) => !!r && !r.error && r.currentAnalysis?.asOf != null
    && r.currentAnalysis.asOf + step <= now && now - (r.currentAnalysis.asOf + step) <= step + 120;
  const last = candles.at(-1);
  if (!live || !last || last.time + 300 > now || now - (last.time + 300) > 420
    || !fresh(h4, 14400) || !fresh(h1, 3600) || !m15.length || m15.some(r => !fresh(r, 900)))
    return { status: 'data' as HierarchyStatus, rows: [] as StrategyAnalysisResult[] };
  const direction = h4!.currentAnalysis!.direction;
  if (direction === 'neutral' || direction !== h1!.currentAnalysis!.direction)
    return { status: 'direction' as HierarchyStatus, rows: [] as StrategyAnalysisResult[] };
  // Snapshots must have existed before the M5 bar opened. Never apply a new H4
  // direction retrospectively to a confirmation that formed before that close.
  const available = Math.max(h4!.currentAnalysis!.asOf! + timeframeSeconds.H4, h1!.currentAnalysis!.asOf! + timeframeSeconds.H1);
  if (available > last.time) return { status: 'data' as HierarchyStatus, rows: [] as StrategyAnalysisResult[] };
  const rows = m15.map(r => ({ ...r, currentAnalysis: r.currentAnalysis && {
    ...r.currentAnalysis,
    overlays: r.currentAnalysis.direction === direction ? r.currentAnalysis.overlays : [],
  } }));
  return { status: 'ready' as HierarchyStatus, rows };
}

/** Fixed H4/H1 -> M15 -> M5 route. Losing either bias/data resets pending work;
 * reconnection starts silently and cannot complete a sequence from a blind gap. */
export class Ict2HierarchyTracker {
  private tracker = new EntrySequenceTracker('M15', 'M5');
  update(h4: StrategyAnalysisResult | undefined, h1: StrategyAnalysisResult | undefined,
    rows: readonly StrategyAnalysisResult[], candles: readonly Candle[], now: number, sessions: SessionSettings, live: boolean) {
    const gate = ict2HierarchyGate(h4, h1, rows, candles, now, live);
    if (gate.status !== 'ready') {
      this.tracker = new EntrySequenceTracker('M15', 'M5');
      return { status: gate.status, events: [], progress: rows.map(r => ({ strategyId: r.strategyId, analyzerId: 'ict2', stage: 'waiting' } as EntryProgress)) };
    }
    return { status: gate.status, ...this.tracker.update(gate.rows, candles, now, sessions) };
  }
}
