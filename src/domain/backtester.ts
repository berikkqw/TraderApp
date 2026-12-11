import type { AnalysisSignal, AnalyzerOptions, Candle, SignalDirection, StrategyAnalyzer } from './strategyAnalyzer.js';
import { resolveAnalyzerOptions, validateAnalysisResult, validateCandles } from './analysisPrimitives.js';

/** Prefix replay is intentionally bounded; use separate runs for larger research windows. */
export const MAX_BACKTEST_CANDLES = 5_000;

export interface BacktestOptions {
  analyzerOptions?: AnalyzerOptions;
  /** Overrides analyzerOptions.rr. Targets are recalculated from the next bar's actual open. */
  rr?: number;
  /** Fixed round-trip cost in initial-risk units, deducted once per closed trade. */
  costR?: number;
  /** OHLC cannot reveal which barrier was reached first; conservative by default. */
  intrabarPolicy?: 'stopFirst' | 'targetFirst';
  /** Default false: an unfinished position is reported separately, never counted as a win/loss. */
  closeAtEnd?: boolean;
}

export interface BacktestEntry {
  signalId: string;
  direction: SignalDirection;
  signalBarIndex: number;
  signalTime: number;
  entryBarIndex: number;
  entryTime: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  initialRisk: number;
}
export type BacktestExitReason = 'stopLoss' | 'takeProfit' | 'gapStop' | 'gapTarget' | 'endOfData';
export interface BacktestTrade extends BacktestEntry {
  exitBarIndex: number;
  exitTime: number;
  exit: number;
  exitReason: BacktestExitReason;
  /** Both barriers occurred inside this bar after its open; their order is unknowable. */
  ambiguous: boolean;
  grossR: number;
  netR: number;
}
export interface BacktestOpenPosition extends BacktestEntry {
  lastBarIndex: number;
  lastTime: number;
  lastPrice: number;
  unrealizedGrossR: number;
}
export type BacktestSkipReason = 'duplicateSignal' | 'positionOpen' | 'conflictingSignals' | 'lowerPriority'
  | 'gapInvalidStop' | 'invalidFillArithmetic';
export interface BacktestSkippedSignal {
  signalId: string;
  barIndex: number;
  time: number;
  reason: BacktestSkipReason;
}
export interface BacktestEquityPoint {
  /** -1 / null is the initial zero-risk-equity point before any bar. */
  barIndex: number;
  time: number | null;
  equityR: number;
  drawdownR: number;
  tradeCount: number;
}
export type BacktestConfidence = 'low' | 'medium' | 'high';
export interface BacktestStats {
  tradeCount: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number | null;
  avgR: number | null;
  totalR: number;
  profitFactor: number | null;
  profitFactorState: 'finite' | 'noLosses' | 'noMovement';
  /** Realized closed-trade equity peak-to-trough decline, including the initial zero peak. */
  maxDrawdownR: number;
  ambiguousTrades: number;
  /** Sample-size heuristic only, not statistical significance or predictive probability. */
  confidence: BacktestConfidence;
}
export interface BacktestResult {
  analyzerId: string;
  rr: number;
  costR: number;
  intrabarPolicy: 'stopFirst' | 'targetFirst';
  trades: BacktestTrade[];
  openPosition: BacktestOpenPosition | null;
  /** Fresh final-bar setups that cannot fill because no next open was supplied. */
  pendingSignals: AnalysisSignal[];
  skippedSignals: BacktestSkippedSignal[];
  equityCurve: BacktestEquityPoint[];
  stats: BacktestStats;
}

function finite(value: number): number {
  if (!Number.isFinite(value)) throw new Error('STATS_OVERFLOW');
  return Object.is(value, -0) ? 0 : value;
}

/** Compensated summation keeps small R changes between large gains and losses. */
class Sum {
  private sum = 0;
  private correction = 0;
  add(value: number): number {
    const next = finite(this.sum + finite(value));
    this.correction = finite(this.correction + (Math.abs(this.sum) >= Math.abs(value)
      ? (this.sum - next) + value : (value - next) + this.sum));
    this.sum = next;
    return this.value();
  }
  value(): number { return finite(this.sum + this.correction); }
}

function freezeOptions(options: AnalyzerOptions): AnalyzerOptions {
  // Each invocation receives fresh nested objects: a plugin cannot influence a later bar.
  const sessions = options.sessions;
  return Object.freeze({
    ...options,
    ...(sessions ? { sessions: Object.freeze({
      ...sessions,
      asia: Object.freeze({ ...sessions.asia }),
      london: Object.freeze({ ...sessions.london }),
      newYork: Object.freeze({ ...sessions.newYork }),
    }) } : {}),
  });
}

function validateOptions(options: BacktestOptions): Required<Omit<BacktestOptions, 'analyzerOptions'>> & { analyzerOptions: AnalyzerOptions } {
  if (!options || typeof options !== 'object' || Array.isArray(options)
    || Object.keys(options).some(key => !['analyzerOptions', 'rr', 'costR', 'intrabarPolicy', 'closeAtEnd'].includes(key))) {
    throw new Error('VALIDATION_ERROR');
  }
  const analyzerOptions = resolveAnalyzerOptions(options.analyzerOptions);
  const rr = options.rr ?? analyzerOptions.rr;
  const costR = options.costR ?? 0;
  const intrabarPolicy = options.intrabarPolicy ?? 'stopFirst';
  const closeAtEnd = options.closeAtEnd ?? false;
  if (typeof rr !== 'number' || !Number.isFinite(rr) || rr <= 0 || rr > 100
    || typeof costR !== 'number' || !Number.isFinite(costR) || costR < 0
    || !['stopFirst', 'targetFirst'].includes(intrabarPolicy)
    || typeof closeAtEnd !== 'boolean'
    || options.rr === null || options.costR === null || options.intrabarPolicy === null || options.closeAtEnd === null) {
    throw new Error('VALIDATION_ERROR');
  }
  // Preserve omitted options so a plugin can supply its own documented defaults
  // (for example ICT's default killzone requirement).
  return { rr, costR, intrabarPolicy, closeAtEnd, analyzerOptions: freezeOptions({ ...options.analyzerOptions, rr }) };
}

function grossReturn(position: BacktestEntry, price: number): number {
  return finite((position.direction === 'buy' ? price - position.entry : position.entry - price) / position.initialRisk);
}

interface Exit { price: number; reason: BacktestExitReason; ambiguous: boolean }
function exitOnBar(position: BacktestEntry, candle: Candle, policy: BacktestOptions['intrabarPolicy']): Exit | null {
  const buy = position.direction === 'buy';
  // The opening print is known to precede the rest of the bar. Stops incur adverse gaps;
  // profit targets receive no optimistic price improvement on favorable gaps.
  if (buy ? candle.open <= position.stopLoss : candle.open >= position.stopLoss) {
    return { price: candle.open, reason: candle.open === position.stopLoss ? 'stopLoss' : 'gapStop', ambiguous: false };
  }
  if (buy ? candle.open >= position.takeProfit : candle.open <= position.takeProfit) {
    return { price: position.takeProfit, reason: candle.open === position.takeProfit ? 'takeProfit' : 'gapTarget', ambiguous: false };
  }
  const stop = buy ? candle.low <= position.stopLoss : candle.high >= position.stopLoss;
  const target = buy ? candle.high >= position.takeProfit : candle.low <= position.takeProfit;
  if (!stop && !target) return null;
  const stopWins = stop && (!target || policy === 'stopFirst');
  return { price: stopWins ? position.stopLoss : position.takeProfit, reason: stopWins ? 'stopLoss' : 'takeProfit', ambiguous: stop && target };
}

/** Pure, one-position-at-a-time simulation of CLOSED, chronological OHLC candles.
 * A close-time signal becomes a market entry only at the next supplied bar's open.
 * Its SL is retained and its TP uses actual fill-to-SL risk × configured RR.
 * Every plugin call receives only a fresh, deeply frozen prefix and frozen options.
 * Plugins must be deterministic/stateless; arbitrary code with external state is not sandboxed.
 * All timestamps identify candle OPEN times; exact intrabar execution times are unavailable.
 * No spread/latency/liquidity model is implied. costR is the explicit simple cost model.
 */
export function runBacktest(analyzer: StrategyAnalyzer, candles: readonly Candle[], options: BacktestOptions = {}): BacktestResult {
  if (!analyzer || typeof analyzer !== 'object' || typeof analyzer.id !== 'string' || !/^[a-z][a-z0-9-]{0,79}$/.test(analyzer.id)
    || typeof analyzer.name !== 'string' || !analyzer.name.trim() || analyzer.name.length > 100
    || typeof analyzer.analyze !== 'function') throw new Error('VALIDATION_ERROR');
  validateCandles(candles);
  if (candles.length > MAX_BACKTEST_CANDLES) throw new Error('VALIDATION_ERROR');
  const config = validateOptions(options);
  const analyzerId = analyzer.id;
  const analyze = analyzer.analyze.bind(analyzer);
  // Snapshot only the declared scalar candle fields, never an original caller-owned object.
  const history = candles.map(candle => ({ time: candle.time, open: candle.open, high: candle.high,
    low: candle.low, close: candle.close, volume: candle.volume }));
  const trades: BacktestTrade[] = [];
  const skippedSignals: BacktestSkippedSignal[] = [];
  const pendingSignals: AnalysisSignal[] = [];
  const equityCurve: BacktestEquityPoint[] = [{ barIndex: -1, time: null, equityR: 0, drawdownR: 0, tradeCount: 0 }];
  const seen = new Set<string>();
  const equity = new Sum();
  const profits = new Sum();
  const losses = new Sum();
  let peakR = 0;
  let maxDrawdownR = 0;
  let position: BacktestEntry | null = null;
  let pending: AnalysisSignal | null = null;
  let wins = 0;
  let lossCount = 0;
  let breakeven = 0;
  let ambiguousTrades = 0;

  function skip(signal: AnalysisSignal, reason: BacktestSkipReason): void {
    skippedSignals.push({ signalId: signal.id, barIndex: signal.barIndex, time: signal.time, reason });
  }
  function close(entry: BacktestEntry, candle: Candle, index: number, exit: Exit): void {
    const grossR = grossReturn(entry, exit.price);
    const netR = finite(grossR - config.costR);
    trades.push({ ...entry, exitBarIndex: index, exitTime: candle.time, exit: exit.price,
      exitReason: exit.reason, ambiguous: exit.ambiguous, grossR, netR });
    if (netR > 0) { wins++; profits.add(netR); }
    else if (netR < 0) { lossCount++; losses.add(-netR); }
    else breakeven++;
    if (exit.ambiguous) ambiguousTrades++;
    const equityR = equity.add(netR);
    peakR = Math.max(peakR, equityR);
    const drawdownR = finite(peakR - equityR);
    maxDrawdownR = Math.max(maxDrawdownR, drawdownR);
    equityCurve.push({ barIndex: index, time: candle.time, equityR, drawdownR, tradeCount: trades.length });
    position = null;
  }

  for (let index = 0; index < history.length; index++) {
    const candle = history[index];
    if (pending) {
      const signal = pending;
      pending = null;
      const initialRisk = signal.direction === 'buy' ? candle.open - signal.stopLoss : signal.stopLoss - candle.open;
      const targetDistance = initialRisk * config.rr;
      const takeProfit = candle.open + (signal.direction === 'buy' ? targetDistance : -targetDistance);
      if (initialRisk <= 0) skip(signal, 'gapInvalidStop');
      else if (!Number.isFinite(initialRisk) || !Number.isFinite(targetDistance) || !Number.isFinite(takeProfit)
        || takeProfit <= 0 || takeProfit === candle.open) skip(signal, 'invalidFillArithmetic');
      else position = { signalId: signal.id, direction: signal.direction, signalBarIndex: signal.barIndex,
        signalTime: signal.time, entryBarIndex: index, entryTime: candle.time, entry: candle.open,
        stopLoss: signal.stopLoss, takeProfit, initialRisk };
    }
    if (position) {
      const exit = exitOnBar(position, candle, config.intrabarPolicy);
      if (exit) close(position, candle, index, exit);
      else if (config.closeAtEnd && index === history.length - 1) {
        close(position, candle, index, { price: candle.close, reason: 'endOfData', ambiguous: false });
      }
    }

    const prefix: readonly Candle[] = Object.freeze(history.slice(0, index + 1).map(candle => Object.freeze({ ...candle })));
    const analysis = validateAnalysisResult(analyze(prefix, freezeOptions(config.analyzerOptions)), prefix, analyzerId);
    const candidates: AnalysisSignal[] = [];
    for (const supplied of analysis.signals) {
      const signal = { ...supplied };
      if (seen.has(signal.id)) skip(signal, 'duplicateSignal');
      else { seen.add(signal.id); candidates.push(signal); }
    }
    if (!candidates.length) continue;
    if (position) { candidates.forEach(signal => skip(signal, 'positionOpen')); continue; }
    if (new Set(candidates.map(signal => signal.direction)).size > 1) {
      candidates.forEach(signal => skip(signal, 'conflictingSignals'));
      continue;
    }
    candidates.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const [selected, ...others] = candidates;
    others.forEach(signal => skip(signal, 'lowerPriority'));
    if (index === history.length - 1) pendingSignals.push(selected);
    else pending = selected;
  }

  const last = history.at(-1);
  const openPosition: BacktestOpenPosition | null = position && last ? {
    ...position, lastBarIndex: history.length - 1, lastTime: last.time, lastPrice: last.close,
    unrealizedGrossR: grossReturn(position, last.close),
  } : null;
  const grossProfit = profits.value();
  const grossLoss = losses.value();
  return {
    analyzerId, rr: config.rr, costR: config.costR, intrabarPolicy: config.intrabarPolicy,
    trades, openPosition, pendingSignals, skippedSignals, equityCurve,
    stats: {
      tradeCount: trades.length, wins, losses: lossCount, breakeven,
      winRate: trades.length ? wins / trades.length * 100 : null,
      avgR: trades.length ? finite(equity.value() / trades.length) : null,
      totalR: equity.value(), profitFactor: grossLoss ? finite(grossProfit / grossLoss) : null,
      profitFactorState: grossLoss > 0 ? 'finite' : grossProfit > 0 ? 'noLosses' : 'noMovement',
      maxDrawdownR, ambiguousTrades,
      confidence: trades.length < 30 ? 'low' : trades.length <= 100 ? 'medium' : 'high',
    },
  };
}
