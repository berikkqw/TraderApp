import { invertedGaps, liquidityLevels } from '../priceEvidence.js';
import type {
  AnalysisDirection, AnalysisLevel, AnalysisMarker, AnalysisOverlay, AnalysisResult,
  AnalysisSignal, AnalysisZone, AnalyzerOptions, Candle, ConfirmedSwing, StrategyAnalyzer,
} from '../strategyAnalyzer.js';
import { emptyAnalysis, findConfirmedSwings, makeSignal, resolveAnalyzerOptions, validateCandles } from '../analysisPrimitives.js';
import { getActiveSessions, getSessionBands, MAX_SESSION_RANGE_SECONDS } from '../sessions.js';

interface TrackedZone { zone: AnalysisZone; direction: 'buy' | 'sell'; pattern: 'fvg' | 'order_block' }
interface LiquidityPool {
  kind: 'high' | 'low'; first: ConfirmedSwing; min: number; max: number;
  touches: number; level?: AnalysisLevel;
}

/** A deliberately explicit, reproducible interpretation of SMC/ICT patterns.
 * Pivots require right-hand confirmation. Only close breaks and previously
 * confirmed liquidity sweeps produce setups; zones alone never imply an entry.
 * Candle.time is the opening timestamp, so session membership uses that timestamp.
 */
function analyze(id: 'smc' | 'ict', candles: readonly Candle[], input?: AnalyzerOptions): AnalysisResult {
  validateCandles(candles);
  const options = resolveAnalyzerOptions(input);
  if (input?.requireKillzone === undefined) options.requireKillzone = id === 'ict';
  if (candles.length === 0) return emptyAnalysis(candles);
  const result = emptyAnalysis(candles);
  const overlays: AnalysisOverlay[] = result.overlays;
  const finalIndex = candles.length - 1;
  const swings = findConfirmedSwings(candles, options.swingLeft, options.swingRight);
  const confirmations = new Map<number, ConfirmedSwing[]>();
  for (const swing of swings) confirmations.set(swing.confirmedIndex, [...(confirmations.get(swing.confirmedIndex) ?? []), swing]);
  let high: ConfirmedSwing | undefined;
  let low: ConfirmedSwing | undefined;
  let highBroken = false;
  let lowBroken = false;
  let direction: AnalysisDirection = 'neutral';
  let zones: TrackedZone[] = [];
  let pools: LiquidityPool[] = [];

  function marker(kind: string, label: string, index: number, price: number, bias: AnalysisDirection, suffix = ''): AnalysisMarker {
    return {
      id: `${id}:${kind}:${candles[index].time}${suffix}`, type: 'marker', kind, label,
      time: candles[index].time, price, direction: bias,
      detectedIndex: index, detectedAt: candles[index].time,
    };
  }

  function zone(pattern: TrackedZone['pattern'], side: 'buy' | 'sell', index: number, anchor: number, bottom: number, top: number) {
    if (!(bottom < top)) return;
    const shape: AnalysisZone = {
      id: `${id}:${pattern}:${side}:${candles[index].time}`, type: 'zone',
      kind: `${pattern}_${side === 'buy' ? 'bullish' : 'bearish'}`,
      label: `${side === 'buy' ? 'Bullish' : 'Bearish'} ${pattern === 'fvg' ? 'FVG' : 'order block'}`,
      low: bottom, high: top, fromTime: candles[anchor].time, toTime: candles[index].time,
      detectedIndex: index, detectedAt: candles[index].time, active: true,
    };
    overlays.push(shape);
    zones.push({ zone: shape, direction: side, pattern });
  }

  function emit(kind: string, side: 'buy' | 'sell', index: number, rawStop: number, reason: string, suffix = '') {
    // Historical markers remain visible, but a setup can be emitted only now.
    if (index !== finalIndex) return;
    const activeSession = getActiveSessions(candles[index].time, options.sessions).length > 0;
    if (options.requireKillzone && !activeSession) return;
    const start = Math.max(0, index - options.rangeLookback + 1);
    let rangeHigh = -Infinity;
    let rangeLow = Infinity;
    for (let k = start; k <= index; k++) { rangeHigh = Math.max(rangeHigh, candles[k].high); rangeLow = Math.min(rangeLow, candles[k].low); }
    const midpoint = rangeLow + (rangeHigh - rangeLow) / 2;
    const favorableRange = side === 'buy' ? candles[index].close <= midpoint : candles[index].close >= midpoint;
    const signal = makeSignal({
      analyzerId: id, kind, direction: side, barIndex: index, candles,
      stopLoss: rawStop + (side === 'buy' ? -options.stopBuffer : options.stopBuffer),
      rr: options.rr, score: 60 + (activeSession ? 10 : 0) + (favorableRange ? 10 : 0), reason,
      id: `${id}:${kind}:${side}:${candles[index].time}${suffix}`,
    });
    if (signal) result.signals.push(signal);
  }

  for (let index = 0; index < candles.length; index++) {
    const candle = candles[index];
    // Invalidation only considers bars AFTER the pattern was detected.
    zones = zones.filter(item => {
      item.zone.toTime = candle.time;
      const invalid = item.pattern === 'fvg'
        ? item.direction === 'buy' ? candle.low <= item.zone.low : candle.high >= item.zone.high
        : item.direction === 'buy' ? candle.close < item.zone.low : candle.close > item.zone.high;
      if (invalid) item.zone.active = false;
      return !invalid;
    });

    // Only pools already observable on an earlier close may be swept. A consumed
    // pool is retired, so neither a repeated wick nor a future pivot can reemit it.
    pools = pools.filter(pool => {
      if (!pool.level) return pool.kind === 'high'
        ? candle.close <= pool.max + options.levelTolerance + options.breakoutBuffer
        : candle.close >= pool.min - options.levelTolerance - options.breakoutBuffer;
      pool.level.toTime = candle.time;
      const isHigh = pool.kind === 'high';
      const swept = isHigh
        ? candle.high > pool.max + options.breakoutBuffer && candle.close < pool.min
        : candle.low < pool.min - options.breakoutBuffer && candle.close > pool.max;
      const broken = isHigh ? candle.close > pool.max + options.breakoutBuffer : candle.close < pool.min - options.breakoutBuffer;
      if (!swept && !broken) return true;
      pool.level.active = false;
      if (swept) {
        const side = isHigh ? 'sell' : 'buy';
        const kind = isHigh ? 'liquidity_sweep_high' : 'liquidity_sweep_low';
        overlays.push(marker(kind, isHigh ? 'Equal-high sweep' : 'Equal-low sweep', index, isHigh ? pool.max : pool.min, isHigh ? 'bearish' : 'bullish', `:${pool.first.time}`));
        emit(kind, side, index, isHigh ? candle.high : candle.low, 'Wick swept a confirmed liquidity pool and closed back through it.', `:${pool.first.time}`);
      }
      return false;
    });

    const previous = candles[index - 1];
    let breakSide: 'buy' | 'sell' | undefined;
    let brokenSwing: ConfirmedSwing | undefined;
    if (previous && high && !highBroken && previous.close <= high.price + options.breakoutBuffer && candle.close > high.price + options.breakoutBuffer) {
      breakSide = 'buy'; brokenSwing = high; highBroken = true;
    } else if (previous && low && !lowBroken && previous.close >= low.price - options.breakoutBuffer && candle.close < low.price - options.breakoutBuffer) {
      breakSide = 'sell'; brokenSwing = low; lowBroken = true;
    }
    if (breakSide && brokenSwing) {
      const bias = breakSide === 'buy' ? 'bullish' : 'bearish';
      const kind = direction !== 'neutral' && direction !== bias ? 'choch' : 'bos';
      direction = bias;
      overlays.push(marker(kind, `${bias === 'bullish' ? 'Bullish' : 'Bearish'} ${kind.toUpperCase()}`, index, brokenSwing.price, bias));
      const stop = breakSide === 'buy'
        ? low && low.price < candle.close ? low.price : candle.low
        : high && high.price > candle.close ? high.price : candle.high;
      emit(kind, breakSide, index, stop, `Close broke the latest confirmed swing ${breakSide === 'buy' ? 'high' : 'low'}.`);
      for (let k = index - 1; k >= Math.max(0, index - options.orderBlockLookback); k--) {
        const candidate = candles[k];
        if (breakSide === 'buy' ? candidate.close < candidate.open : candidate.close > candidate.open) {
          zone('order_block', breakSide, index, k, candidate.low, candidate.high);
          break;
        }
      }
    }

    if (index >= 2) {
      const first = candles[index - 2];
      if (candle.low - first.high > options.minGap) zone('fvg', 'buy', index, index - 2, first.high, candle.low);
      if (first.low - candle.high > options.minGap) zone('fvg', 'sell', index, index - 2, candle.high, first.low);
    }

    // Confirmation is processed after this bar's events: no retroactive signals.
    for (const swing of confirmations.get(index) ?? []) {
      const prior = swing.kind === 'high' ? high : low;
      const equal = prior && Math.abs(swing.price - prior.price) <= options.levelTolerance;
      const label = !prior ? swing.kind === 'high' ? 'H' : 'L'
        : equal ? swing.kind === 'high' ? 'EH' : 'EL'
        : swing.kind === 'high' ? swing.price > prior.price ? 'HH' : 'LH' : swing.price > prior.price ? 'HL' : 'LL';
      const pivotDirection = label === 'HH' || label === 'HL' ? 'bullish' : label === 'LH' || label === 'LL' ? 'bearish' : 'neutral';
      overlays.push({
        id: `${id}:structure:${swing.kind}:${swing.time}`, type: 'marker', kind: `structure_${label.toLowerCase()}`, label,
        time: swing.time, price: swing.price, direction: pivotDirection,
        detectedIndex: index, detectedAt: candle.time,
      });
      if (swing.kind === 'high') { high = swing; highBroken = false; }
      else { low = swing; lowBroken = false; }
      let pool = pools.find(item => item.kind === swing.kind && Math.abs(swing.price - item.first.price) <= options.levelTolerance);
      if (!pool) {
        pool = { kind: swing.kind, first: swing, min: swing.price, max: swing.price, touches: 0 };
        pools.push(pool);
      }
      pool.touches++;
      pool.min = Math.min(pool.min, swing.price);
      pool.max = Math.max(pool.max, swing.price);
      if (pool.touches >= Math.max(2, options.minTouches)) {
        if (!pool.level) {
          pool.level = {
            id: `${id}:liquidity:${swing.kind}:${pool.first.time}`, type: 'level',
            kind: swing.kind === 'high' ? 'equal_highs' : 'equal_lows', label: swing.kind === 'high' ? 'Equal highs' : 'Equal lows',
            price: swing.kind === 'high' ? pool.max : pool.min, fromTime: pool.first.time, toTime: candle.time,
            touches: pool.touches, active: true, detectedIndex: index, detectedAt: candle.time,
          };
          overlays.push(pool.level);
        } else {
          pool.level.touches = pool.touches;
          pool.level.price = swing.kind === 'high' ? pool.max : pool.min;
        }
      }
    }
  }

  const rangeStart = Math.max(0, candles.length - options.rangeLookback);
  let bottom = Infinity;
  let top = -Infinity;
  for (let i = rangeStart; i < candles.length; i++) { bottom = Math.min(bottom, candles[i].low); top = Math.max(top, candles[i].high); }
  const last = candles[finalIndex];
  if (bottom < top) {
    const midpoint = bottom + (top - bottom) / 2;
    for (const [kind, lower, upper] of [['discount', bottom, midpoint], ['premium', midpoint, top]] as const) {
      // Adjacent representable prices need not have a representable midpoint.
      if (!(lower < upper)) continue;
      overlays.push({
        id: `${id}:${kind}:${last.time}`, type: 'zone', kind, label: kind === 'premium' ? 'Premium' : 'Discount',
        low: lower, high: upper, fromTime: candles[rangeStart].time, toTime: last.time,
        active: true, detectedIndex: finalIndex, detectedAt: last.time,
      });
    }
    overlays.push({
      id: `${id}:equilibrium:${last.time}`, type: 'level', kind: 'equilibrium', label: 'Range equilibrium',
      price: midpoint, fromTime: candles[rangeStart].time, toTime: last.time,
      touches: 0, active: true, detectedIndex: finalIndex, detectedAt: last.time,
    });
    // These are current range/session snapshots, not claims that today's full
    // range was already known at the start of each session.
    const from = Math.max(candles[rangeStart].time, last.time - MAX_SESSION_RANGE_SECONDS);
    for (const band of getSessionBands(from, last.time, options.sessions)) {
      overlays.push({
        id: `${id}:killzone:${band.name}:${band.start}`, type: 'zone', kind: `killzone_${band.name}`, label: band.name,
        low: bottom, high: top, fromTime: band.start, toTime: band.end,
        active: getActiveSessions(last.time, options.sessions).some(active => active.name === band.name && active.start <= band.start && active.end >= band.end),
        detectedIndex: finalIndex, detectedAt: last.time,
      });
    }
  }
  overlays.push(...invertedGaps(candles,id,options.minGap,options.rangeLookback),...liquidityLevels(candles,swings,id));
  result.direction = direction;
  result.score = result.signals.length ? Math.max(...result.signals.map((signal: AnalysisSignal) => signal.score)) : direction === 'neutral' ? 0 : 40;
  return result;
}

export const smcAnalyzer: StrategyAnalyzer = {
  id: 'smc', name: 'Smart Money Concepts', analyze: (candles, options) => analyze('smc', candles, options),
};
export const ictAnalyzer: StrategyAnalyzer = {
  id: 'ict', name: 'ICT', analyze: (candles, options) => analyze('ict', candles, options),
};
