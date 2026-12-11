import type { AnalyzerOptions, Candle, SignalDirection } from './strategyAnalyzer.js';
import { trendSetups } from './analyzers/trend.js';

export interface TimeMachineTrade {
  time: number; direction: SignalDirection; entry: number; stop: number; target: number;
  outcome: 'win' | 'loss' | 'open'; r: number; exitTime: number | null; bars: number;
}
export interface TimeMachineStats {
  trades: number; wins: number; losses: number; open: number;
  winRate: number | null; avgR: number | null; totalR: number; profitFactor: number | null; maxDrawdownR: number;
}
export interface MonteCarloSummary { runs: number; totalR: [number, number, number]; maxDrawdownR: [number, number, number]; lossProbability: number }
export interface TimeMachineResult { from: number | null; to: number | null; candles: number; trades: TimeMachineTrade[]; stats: TimeMachineStats; monteCarlo: MonteCarloSummary | null }

/** Replays every Trend Pullback setup on closed history. Entry at the signal close;
 * if one candle touches both stop and target the stop is assumed first (conservative).
 * costR subtracts spread/commission per trade in R units. Trades still running at
 * the end of history are reported as open and excluded from the statistics. */
export function runTrendTimeMachine(candles: readonly Candle[], options: AnalyzerOptions & { costR?: number; runs?: number; seed?: number } = {}): TimeMachineResult {
  const { costR = 0, runs = 10_000, seed = 42, ...analyzer } = options;
  if (!Number.isFinite(costR) || costR < 0 || costR > 1 || !Number.isSafeInteger(runs) || runs < 0 || runs > 50_000) throw new Error('VALIDATION_ERROR');
  const { setups, rr } = trendSetups(candles, analyzer);
  const trades: TimeMachineTrade[] = setups.map(setup => {
    const buy = setup.direction === 'buy', risk = Math.abs(setup.entry - setup.stop);
    const target = setup.entry + (buy ? 1 : -1) * risk * rr;
    for (let j = setup.index + 1; j < candles.length; j++) {
      const c = candles[j];
      const stopHit = buy ? c.low <= setup.stop : c.high >= setup.stop;
      const targetHit = buy ? c.high >= target : c.low <= target;
      if (stopHit) return { time: candles[setup.index].time, direction: setup.direction, entry: setup.entry, stop: setup.stop, target, outcome: 'loss', r: -1 - costR, exitTime: c.time, bars: j - setup.index };
      if (targetHit) return { time: candles[setup.index].time, direction: setup.direction, entry: setup.entry, stop: setup.stop, target, outcome: 'win', r: rr - costR, exitTime: c.time, bars: j - setup.index };
    }
    return { time: candles[setup.index].time, direction: setup.direction, entry: setup.entry, stop: setup.stop, target, outcome: 'open', r: 0, exitTime: null, bars: candles.length - 1 - setup.index };
  });
  const closed = trades.filter(t => t.outcome !== 'open').map(t => t.r);
  const stats = summarize(closed, trades.length);
  return { from: candles[0]?.time ?? null, to: candles.at(-1)?.time ?? null, candles: candles.length, trades, stats,
    monteCarlo: closed.length >= 5 && runs > 0 ? monteCarlo(closed, runs, seed) : null };
}

function drawdown(rs: readonly number[]): number {
  let equity = 0, peak = 0, worst = 0;
  for (const r of rs) { equity += r; peak = Math.max(peak, equity); worst = Math.max(worst, peak - equity); }
  return worst;
}
function summarize(rs: readonly number[], total: number): TimeMachineStats {
  const wins = rs.filter(r => r > 0).length, losses = rs.filter(r => r <= 0).length;
  const gross = rs.filter(r => r > 0).reduce((a, b) => a + b, 0), loss = -rs.filter(r => r <= 0).reduce((a, b) => a + b, 0);
  const totalR = rs.reduce((a, b) => a + b, 0);
  return { trades: total, wins, losses, open: total - rs.length, winRate: rs.length ? wins / rs.length * 100 : null,
    avgR: rs.length ? totalR / rs.length : null, totalR, profitFactor: loss > 0 ? gross / loss : null, maxDrawdownR: drawdown(rs) };
}
/** Bootstrap: resample the same number of closed trades with replacement. */
function monteCarlo(rs: readonly number[], runs: number, seed: number): MonteCarloSummary {
  let state = seed >>> 0 || 1;
  const random = () => { state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0; return state / 4294967296; };
  const totals: number[] = [], drawdowns: number[] = [];
  const path = new Array<number>(rs.length);
  for (let run = 0; run < runs; run++) {
    let total = 0;
    for (let i = 0; i < rs.length; i++) { path[i] = rs[Math.floor(random() * rs.length)]; total += path[i]; }
    totals.push(total); drawdowns.push(drawdown(path));
  }
  totals.sort((a, b) => a - b); drawdowns.sort((a, b) => a - b);
  const pick = (values: number[], q: number) => values[Math.min(values.length - 1, Math.floor(q * values.length))];
  return { runs, totalR: [pick(totals, 0.05), pick(totals, 0.5), pick(totals, 0.95)], maxDrawdownR: [pick(drawdowns, 0.05), pick(drawdowns, 0.5), pick(drawdowns, 0.95)],
    lossProbability: totals.filter(t => t < 0).length / runs * 100 };
}
