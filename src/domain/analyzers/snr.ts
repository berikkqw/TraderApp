import type {
  AnalysisMarker, AnalysisResult, AnalysisSignal, Candle, ConfirmedSwing,
  ResolvedAnalyzerOptions, SignalDirection, StrategyAnalyzer,
} from '../strategyAnalyzer.js';
import { emptyAnalysis, findConfirmedSwings, makeSignal, resolveAnalyzerOptions, validateCandles } from '../analysisPrimitives.js';
import { getActiveSessions } from '../sessions.js';

interface Breakout {
  index: number;
  direction: SignalDirection;
  retested: boolean;
  score: number;
}
interface Level {
  id: string;
  kind: 'high' | 'low';
  /** The first confirmed pivot is a fixed anchor, never a hindsight centroid. */
  price: number;
  fromTime: number;
  detectedIndex: number;
  detectedAt: number;
  touches: number;
  eligibleFrom: number;
  breakout: Breakout | null;
}

function addSwing(levels: Level[], swing: ConfirmedSwing, options: ResolvedAnalyzerOptions): void {
  const matching = levels.filter(level => level.kind === swing.kind && Math.abs(level.price - swing.price) <= options.levelTolerance)
    .sort((a, b) => Math.abs(a.price - swing.price) - Math.abs(b.price - swing.price) || a.detectedIndex - b.detectedIndex);
  const match = matching[0];
  if (match) {
    match.touches++;
    if (match.touches === options.minTouches) match.eligibleFrom = swing.confirmedIndex + 1;
    return;
  }
  levels.push({
    id: `snr:${swing.kind}:${swing.time}`,
    kind: swing.kind,
    price: swing.price,
    fromTime: swing.time,
    detectedIndex: swing.confirmedIndex,
    detectedAt: swing.confirmedAt,
    touches: 1,
    eligibleFrom: options.minTouches === 1 ? swing.confirmedIndex + 1 : Infinity,
    breakout: null,
  });
}

function setupSignal(level: Level, kind: 'breakout' | 'retest', direction: SignalDirection, index: number,
  candles: readonly Candle[], options: ResolvedAnalyzerOptions): AnalysisSignal | null {
  const candle = candles[index];
  const stopLoss = direction === 'buy'
    ? Math.min(level.price - options.levelTolerance, candle.low) - options.stopBuffer
    : Math.max(level.price + options.levelTolerance, candle.high) + options.stopBuffer;
  return makeSignal({
    id: `${level.id}:${kind}:${candle.time}`,
    analyzerId: 'snr', kind, direction, barIndex: index, candles, stopLoss,
    rr: options.rr,
    score: Math.min(95, (kind === 'breakout' ? 55 : 65) + Math.min(level.touches, 6) * 5),
    reason: `${kind === 'breakout' ? 'Close crossed' : 'Price retested and held'} ${level.kind === 'high' ? 'resistance' : 'support'} at ${level.price} (${level.touches} confirmed pivot touches).`,
  });
}

/** Swing-based S/R with causal confirmation, close breakouts and later retests.
 * Only strict pivots count as touches. High and low clusters are separate, each
 * anchored to its first pivot; tolerance never shifts an existing level.
 * A newly strengthened level is usable on the following bar, and a breakout
 * needs a fresh close crossing. Closing back through a broken level cancels its
 * pending retest; a future crossing may start a new breakout cycle.
 */
export const snrAnalyzer: StrategyAnalyzer = {
  id: 'snr',
  name: 'Swing Support / Resistance',
  analyze(candles, inputOptions): AnalysisResult {
    validateCandles(candles);
    const options = resolveAnalyzerOptions(inputOptions);
    if (!candles.length) return emptyAnalysis(candles);
    const swings = findConfirmedSwings(candles, options.swingLeft, options.swingRight);
    const levels: Level[] = [];
    const markers: AnalysisMarker[] = [];
    const signals: AnalysisSignal[] = [];
    let swingCursor = 0;
    for (let index = 0; index < candles.length; index++) {
      const candle = candles[index];
      const previous = candles[index - 1];
      // Use only the levels known before this bar. Confirmation on this close
      // must never retroactively create a crossing that happened earlier.
      for (const level of levels) {
        if (!previous || index < level.eligibleFrom) continue;
        let kind: 'breakout' | 'retest' | null = null;
        const direction: SignalDirection = level.kind === 'high' ? 'buy' : 'sell';
        const breakoutThreshold = level.price + (direction === 'buy' ? options.breakoutBuffer : -options.breakoutBuffer);
        if (level.breakout) {
          const failed = direction === 'buy' ? candle.close <= level.price : candle.close >= level.price;
          if (failed) level.breakout = null;
          else if (!level.breakout.retested && index > level.breakout.index) {
            const touched = candle.low <= level.price + options.levelTolerance && candle.high >= level.price - options.levelTolerance;
            const held = direction === 'buy' ? candle.close > breakoutThreshold : candle.close < breakoutThreshold;
            if (touched && held) {
              kind = 'retest';
              level.breakout.retested = true;
            }
          }
        } else {
          const crossed = direction === 'buy'
            ? previous.close <= breakoutThreshold && candle.close > breakoutThreshold
            : previous.close >= breakoutThreshold && candle.close < breakoutThreshold;
          if (crossed) {
            kind = 'breakout';
            level.breakout = { index, direction, retested: false, score: 0 };
          }
        }
        if (!kind) continue;
        const signal = setupSignal(level, kind, direction, index, candles, options);
        if (signal && level.breakout) level.breakout.score = signal.score;
        markers.push({
          id: `${level.id}:${kind}:${candle.time}`, type: 'marker', kind,
          label: `${direction === 'buy' ? 'Bullish' : 'Bearish'} ${kind}`,
          time: candle.time, price: candle.close,
          direction: direction === 'buy' ? 'bullish' : 'bearish',
          detectedIndex: index, detectedAt: candle.time,
        });
        if (index === candles.length - 1 && signal && (!options.requireKillzone || getActiveSessions(candle.time, options.sessions).length > 0)) signals.push(signal);
      }
      while (swingCursor < swings.length && swings[swingCursor].confirmedIndex === index) {
        addSwing(levels, swings[swingCursor], options);
        swingCursor++;
      }
    }
    const latest = levels.map(level => level.breakout).filter((value): value is Breakout => value !== null)
      .sort((a, b) => b.index - a.index)[0];
    return {
      asOf: candles[candles.length - 1].time,
      signals,
      overlays: [...levels.map(level => ({
        id: level.id, type: 'level' as const, kind: level.kind === 'high' ? 'resistance' : 'support',
        label: `${level.kind === 'high' ? 'Resistance' : 'Support'} (${level.touches} ${level.touches === 1 ? 'touch' : 'touches'})`,
        price: level.price, fromTime: level.fromTime, toTime: candles[candles.length - 1].time,
        touches: level.touches, active: level.touches >= options.minTouches,
        detectedIndex: level.detectedIndex, detectedAt: level.detectedAt,
      })), ...markers],
      score: signals.length ? Math.max(...signals.map(signal => signal.score)) : latest?.score ?? 0,
      direction: latest ? (latest.direction === 'buy' ? 'bullish' : 'bearish') : 'neutral',
    };
  },
};
