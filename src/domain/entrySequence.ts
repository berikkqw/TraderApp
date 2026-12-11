import type { SessionSettings } from '../../shared/archive.js';
import { getActiveSessions } from './sessions.js';
import { H1_M5_STRATEGY_ID } from '../../shared/strategyPresets.js';
import { timeframeSeconds, type Candle, type ChartTimeframe } from '../../shared/charts.js';
import type { StrategyAnalysisResult } from '../../shared/analysisEngine.js';
import { findConfirmedSwings, validateCandles } from './analysisPrimitives.js';
import type { SignalDirection } from './strategyAnalyzer.js';

export type EntryStage = 'waiting' | 'zone' | 'sweep' | 'entry' | 'cancelled' | 'expired';
export interface EntryZone {
  id: string; low: number; high: number; direction: SignalDirection; knownAt: number;
}
export interface EntryProgress {
  strategyId: string; analyzerId: string; stage: EntryStage; zone?: EntryZone;
  touchedAt?: number; sweptAt?: number; completedAt?: number;
  liquidity?: number; structure?: number; structureKind?: 'bos'|'choch'; stopLoss?: number; entry?: number; takeProfit?: number;
}
export interface EntryEvent extends EntryProgress {
  stage: 'zone' | 'sweep' | 'entry'; time: number; id: string;
}
export const defaultConfirmation: Record<ChartTimeframe, ChartTimeframe | null> = {
  M1: null, M5: 'M1', M15: 'M1', H1: 'M5', H4: 'M15', D1: 'H1',
};

/** Only actionable zones, not session shading or premium/discount halves.
 * Snapshot availability is conservative: the entire HTF candle must be closed.
 * S/R is treated as an exact level (no invented pip tolerance).
 */
export function entryZones(row: StrategyAnalysisResult, higherStep: number): EntryZone[] {
  const analysis = row.currentAnalysis;
  if (row.error || !analysis || analysis.asOf === null) return [];
  if (row.analyzerId === 'ict2' && (analysis.score < 60 || !analysis.overlays.some(o => o.kind.startsWith('killzone_')))) return [];
  return analysis.overlays.flatMap(o => {
    if (o.type === 'marker' || !o.active) return [];
    let direction: SignalDirection;
    let low: number, high: number;
    if (o.type === 'level' && ['support', 'resistance'].includes(o.kind) && o.touches >= 2) {
      direction = o.kind === 'support' ? 'buy' : 'sell';
      low = high = o.price;
    } else if (o.type === 'zone' && /^(fvg|ifvg|order_block|pullback)_(bullish|bearish)$/.test(o.kind)) {
      direction = o.kind.endsWith('bullish') ? 'buy' : 'sell';
      low = o.low; high = o.high;
    } else return [];
    // A lower-timeframe reversal is not permission to trade against the source
    // structure. Neutral HTF structure cannot confirm either direction.
    if (['ict','smc','ict2','trend'].includes(row.analyzerId) && direction !== (analysis.direction==='bullish'?'buy':analysis.direction==='bearish'?'sell':null)) return [];
    if (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0 || high < low) return [];
    return [{ id: o.id, low, high, direction, knownAt: analysis.asOf! + higherStep }];
  });
}

/** One causal sequence per strategy. No broker actions or profitability claim.
 * Start silently at the latest completed LTF bar. Each transition requires a
 * different bar: zone touch -> sweep/reclaim of a preconfirmed 2/2 pivot ->
 * close across the opposite preconfirmed pivot frozen at the sweep.
 * Never infer intra-candle ordering, replay old notifications or reuse a zone.
 */
export class EntrySequenceTracker {
  private lastTime: number | null = null;
  private progress = new Map<string, EntryProgress>();
  private used = new Set<string>();
  private candidates = new Map<string, EntryZone[]>();

  constructor(readonly higher: ChartTimeframe, readonly lower: ChartTimeframe, readonly rr = 2) {
    if (timeframeSeconds[lower] >= timeframeSeconds[higher] || !Number.isFinite(rr) || rr <= 0) throw new Error('VALIDATION_ERROR');
  }

  /** Server-owned checkpoint only; never restore browser input here. */
  checkpoint() {
    return { version: 1 as const, higher: this.higher, lower: this.lower, rr: this.rr, lastTime: this.lastTime,
      progress: [...this.progress], used: [...this.used], candidates: [...this.candidates] };
  }

  static restore(saved: ReturnType<EntrySequenceTracker['checkpoint']>) {
    if(saved.version!==1)throw new Error('CHECKPOINT_VERSION');
    const tracker=new EntrySequenceTracker(saved.higher,saved.lower,saved.rr);
    tracker.lastTime=saved.lastTime; tracker.progress=new Map(saved.progress);
    tracker.used=new Set(saved.used); tracker.candidates=new Map(saved.candidates);
    return tracker;
  }

  update(rows: readonly StrategyAnalysisResult[], candles: readonly Candle[], now: number, sessions?: SessionSettings): { progress: EntryProgress[]; events: EntryEvent[] } {
    validateCandles(candles);
    const step = timeframeSeconds[this.lower];
    const closed = candles.filter(c => c.time + step <= now);
    const events: EntryEvent[] = [];
    const unavailable = new Set(rows.filter(row => row.error || (row.strategyId===H1_M5_STRATEGY_ID && (this.higher!=='H1'||this.lower!=='M5'||row.analyzerId!=='ict')) || !row.currentAnalysis || row.currentAnalysis.asOf === null
      || row.currentAnalysis.asOf + timeframeSeconds[this.higher] > now
      || now - (row.currentAnalysis.asOf + timeframeSeconds[this.higher]) > timeframeSeconds[this.higher] * 2 + 120).map(row => row.strategyId));
    const ids = new Set(rows.map(r => r.strategyId));
    for (const id of this.progress.keys()) if (!ids.has(id)) { this.progress.delete(id); this.candidates.delete(id); }
    for (const row of rows) {
      const old = this.progress.get(row.strategyId);
      if (!old || old.analyzerId !== row.analyzerId) {
        this.progress.set(row.strategyId, { strategyId: row.strategyId, analyzerId: row.analyzerId, stage: 'waiting' });
        this.candidates.delete(row.strategyId);
      }
      const previous = this.candidates.get(row.strategyId) ?? [];
      this.candidates.set(row.strategyId, entryZones(row, timeframeSeconds[this.higher]).map(z => {
        // Preserve the first observed availability of unchanged geometry.
        const known = previous.find(p => p.id === z.id && p.low === z.low && p.high === z.high && p.direction === z.direction);
        return known ?? z;
      }));
    }
    if (!closed.length) return { progress: [...this.progress.values()], events };
    if (this.lastTime === null) {
      this.lastTime = closed.at(-1)!.time;
      return { progress: [...this.progress.values()], events };
    }
    const swings = findConfirmedSwings(closed, 2, 2);
    for (let i = 0; i < closed.length; i++) {
      const c = closed[i];
      if (c.time <= this.lastTime) continue;
      const gap = c.time !== this.lastTime + step;
      for (const p of this.progress.values()) {
        if (unavailable.has(p.strategyId)) {
          // Otherwise a stop/zone breach on this skipped bar could be forgotten
          // and the old sweep could produce a false entry after recovery.
          if (['zone', 'sweep'].includes(p.stage)) p.stage = 'cancelled';
          continue;
        }
        if (p.analyzerId === 'ict2' && !(this.candidates.get(p.strategyId)?.length)) { if (['zone','sweep'].includes(p.stage)) p.stage='cancelled'; continue; }
        if ((p.analyzerId==='ict'||p.analyzerId==='ict2') && sessions && !getActiveSessions(c.time,sessions).length) { if(['zone','sweep'].includes(p.stage))p.stage='cancelled'; continue; }
        if (['zone','sweep'].includes(p.stage) && !(this.candidates.get(p.strategyId)??[]).some(z=>z.id===p.zone?.id && z.low===p.zone.low && z.high===p.zone.high && z.direction===p.zone.direction)) { p.stage='cancelled'; continue; }
        if (gap && ['zone', 'sweep', 'entry'].includes(p.stage)) { p.stage = 'cancelled'; continue; }
        const buy = p.zone?.direction === 'buy';
        if (p.stage === 'entry') {
          if (c.time - p.completedAt! >= step * 3) p.stage = 'expired';
          else if (buy ? c.low <= p.stopLoss! || c.high >= p.takeProfit! : c.high >= p.stopLoss! || c.low <= p.takeProfit!) p.stage = 'cancelled';
          continue;
        }
        if (p.stage === 'zone' || p.stage === 'sweep') {
          if (c.time - p.touchedAt! >= step * 24) { p.stage = 'expired'; continue; }
          if (p.stage === 'zone' && (buy ? c.close < p.zone!.low : c.close > p.zone!.high)) { p.stage = 'cancelled'; continue; }
          if (p.stage === 'sweep' && (buy ? c.low <= p.stopLoss! : c.high >= p.stopLoss!)) { p.stage = 'cancelled'; continue; }
        }
        let event: EntryEvent['stage'] | null = null;
        if (['waiting', 'cancelled', 'expired'].includes(p.stage)) {
          const zone = (this.candidates.get(p.strategyId) ?? [])
            .filter(z => z.knownAt <= c.time && !this.used.has(`${p.strategyId}:${p.analyzerId}:${z.id}`)
              && c.low <= z.high && c.high >= z.low && (z.direction === 'buy' ? c.close >= z.low : c.close <= z.high))
            .sort((a, b) => Math.abs((a.low + a.high) / 2 - c.close) - Math.abs((b.low + b.high) / 2 - c.close) || a.id.localeCompare(b.id))[0];
          if (zone) {
            Object.assign(p, { stage: 'zone', zone, touchedAt: c.time, sweptAt: undefined, completedAt: undefined,
              liquidity: undefined, structure: undefined, structureKind: undefined, stopLoss: undefined, entry: undefined, takeProfit: undefined });
            this.used.add(`${p.strategyId}:${p.analyzerId}:${zone.id}`);
            event = 'zone';
          }
        } else if (p.stage === 'zone') {
          // Pivots must be known BEFORE this bar, including all right-side bars.
          const known = swings.filter(s => s.confirmedIndex < i);
          const liquidity = known.filter(s => s.kind === (buy ? 'low' : 'high')).at(-1);
          const structure = known.filter(s => s.kind === (buy ? 'high' : 'low')).at(-1);
          const swept = liquidity && structure && (buy
            ? c.low < liquidity.price && c.close > liquidity.price && c.close < structure.price
            : c.high > liquidity.price && c.close < liquidity.price && c.close > structure.price);
          if (swept) {
            const highs=known.filter(s=>s.kind==='high').slice(-2),lows=known.filter(s=>s.kind==='low').slice(-2);
            const priorBull=highs.length===2&&lows.length===2&&highs[1].price>highs[0].price&&lows[1].price>lows[0].price;
            const priorBear=highs.length===2&&lows.length===2&&highs[1].price<highs[0].price&&lows[1].price<lows[0].price;
            p.structureKind=(buy?priorBear:priorBull)?'choch':'bos';
            Object.assign(p, { stage: 'sweep', sweptAt: c.time, liquidity: liquidity.price, structure: structure.price, stopLoss: buy ? c.low : c.high });
            event = 'sweep';
          }
        } else if (p.stage === 'sweep') {
          const previous = closed[i - 1];
          const crossed = previous && (buy
            ? previous.close <= p.structure! && c.close > p.structure! && c.close > c.open
            : previous.close >= p.structure! && c.close < p.structure! && c.close < c.open);
          if (crossed) {
            const risk = Math.abs(c.close - p.stopLoss!);
            const tp = c.close + (buy ? 1 : -1) * risk * this.rr;
            if (risk > 0 && tp > 0 && Number.isFinite(tp)) {
              Object.assign(p, { stage: 'entry', entry: c.close, takeProfit: tp, completedAt: c.time });
              event = 'entry';
            }
          }
        }
        // Recovered history updates the timeline but never sounds old alerts.
        if (event && c.time === closed.at(-1)!.time && now - (c.time + step) <= Math.min(step, 120)) events.push({
          ...p, stage: event, time: c.time + step, id: `${p.strategyId}:${p.analyzerId}:${p.zone!.id}:${event}:${c.time}`,
        });
      }
      this.lastTime = c.time;
    }
    for (const p of this.progress.values()) {
      if (p.stage === 'entry' && now >= p.completedAt! + step * 4) p.stage = 'expired';
      else if (['zone', 'sweep'].includes(p.stage) && now >= p.touchedAt! + step * 25) p.stage = 'expired';
    }
    // If a batch invalidated a setup, do not announce its earlier ready event.
    return { progress: [...this.progress.values()].map(p => ({ ...p })), events: events.filter(e => {
      const p = this.progress.get(e.strategyId)!;
      return p.stage !== 'cancelled' && p.stage !== 'expired';
    }) };
  }
}
