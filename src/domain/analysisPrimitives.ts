import { defaultSessionSettings } from '../../shared/archive.js';
import type { Candle } from '../../shared/charts.js';
import { validateSessionSettings } from './tradeSessions.js';
import type { AnalysisOverlay, AnalysisResult, AnalysisSignal, AnalyzerOptions, ConfirmedSwing, ResolvedAnalyzerOptions, SignalDirection } from './strategyAnalyzer.js';

export const MAX_ANALYSIS_CANDLES = 10_000;
const maxTime = 4_133_980_799;
const optionKeys = ['rr', 'swingLeft', 'swingRight', 'levelTolerance', 'minTouches', 'breakoutBuffer', 'stopBuffer', 'minGap', 'orderBlockLookback', 'rangeLookback', 'sessions', 'requireKillzone', 'blackouts'];
function fail(): never { throw new Error('VALIDATION_ERROR'); }
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail();
  return value as Record<string, unknown>;
}
function finite(value: unknown, min = -Infinity, max = Infinity): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return fail();
  return value;
}
function positive(value: unknown): number { const number = finite(value); return number > 0 ? number : fail(); }
function integer(value: unknown, min: number, max: number): number {
  const number = finite(value, min, max); return Number.isSafeInteger(number) ? number : fail();
}
function text(value: unknown, max = 300): string {
  // eslint-disable-next-line no-control-regex -- Analyzer identifiers and labels reject control characters.
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) return fail();
  return value;
}
function boolean(value: unknown): boolean { return typeof value === 'boolean' ? value : fail(); }

/** Completed standard OHLC candles only. No sorting, filling gaps or normalization
 * is performed: malformed chronology must not silently change a backtest.
 */
export function validateCandles(candles: readonly Candle[]): void {
  if (!Array.isArray(candles) || candles.length > MAX_ANALYSIS_CANDLES) fail();
  let previous = -1;
  for (const input of candles) {
    const row = record(input);
    const time = integer(row.time, 0, maxTime);
    const open = positive(row.open), high = positive(row.high), low = positive(row.low), close = positive(row.close);
    finite(row.volume, 0);
    if (time <= previous || high < Math.max(open, low, close) || low > Math.min(open, high, close)) fail();
    previous = time;
  }
}

function blackouts(value: unknown): { from: number; to: number }[] {
  if (!Array.isArray(value) || value.length > 2000) return fail();
  return value.map(item => {
    const row = record(item), from = integer(row.from, 0, maxTime), to = integer(row.to, 0, maxTime);
    if (Object.keys(row).some(key => key !== 'from' && key !== 'to') || to < from) fail();
    return { from, to };
  });
}

export function resolveAnalyzerOptions(input: AnalyzerOptions = {}): ResolvedAnalyzerOptions {
  const options = record(input);
  if (Object.keys(options).some(key => !optionKeys.includes(key))) fail();
  const take = (key: string, fallback: unknown) => options[key] === undefined ? fallback : options[key];
  const rr = positive(take('rr', 2)); if (rr > 100) fail();
  return {
    rr,
    swingLeft: integer(take('swingLeft', 2), 1, 50),
    swingRight: integer(take('swingRight', 2), 1, 50),
    levelTolerance: finite(take('levelTolerance', 0), 0),
    minTouches: integer(take('minTouches', 2), 1, 50),
    breakoutBuffer: finite(take('breakoutBuffer', 0), 0),
    stopBuffer: finite(take('stopBuffer', 0), 0),
    minGap: finite(take('minGap', 0), 0),
    orderBlockLookback: integer(take('orderBlockLookback', 20), 1, 5000),
    rangeLookback: integer(take('rangeLookback', 100), 2, 5000),
    sessions: validateSessionSettings(take('sessions', defaultSessionSettings)),
    requireKillzone: boolean(take('requireKillzone', false)),
    blackouts: blackouts(take('blackouts', [])),
  };
}

/** Strict extrema: a plateau is not a swing. The right-hand bars must already
 * exist; confirmedIndex records the earliest closed prefix that knows a pivot.
 */
export function findConfirmedSwings(candles: readonly Candle[], left: number, right: number): ConfirmedSwing[] {
  validateCandles(candles); integer(left, 1, 50); integer(right, 1, 50);
  const swings: ConfirmedSwing[] = [];
  for (let index = left; index + right < candles.length; index++) {
    const current = candles[index];
    let high = true, low = true;
    for (let offset = -left; offset <= right && (high || low); offset++) {
      if (offset === 0) continue;
      const other = candles[index + offset];
      high &&= current.high > other.high;
      low &&= current.low < other.low;
    }
    for (const kind of ['high', 'low'] as const) if (kind === 'high' ? high : low) {
      swings.push({ kind, index, time: current.time, price: kind === 'high' ? current.high : current.low,
        confirmedIndex: index + right, confirmedAt: candles[index + right].time });
    }
  }
  return swings;
}

interface SignalInput {
  analyzerId: string; kind: string; direction: SignalDirection; barIndex: number;
  candles: readonly Candle[]; stopLoss: number; rr: number; score: number; reason: string; id?: string;
}
/** A non-tradeable price geometry produces no signal, rather than an invalid order. */
export function makeSignal(input: SignalInput): AnalysisSignal | null {
  const candle = input.candles[input.barIndex];
  if (!candle || !Number.isSafeInteger(input.barIndex) || input.barIndex < 0 || !['buy', 'sell'].includes(input.direction)) return null;
  const entry = candle.close, risk = input.direction === 'buy' ? entry - input.stopLoss : input.stopLoss - entry;
  const takeProfit = entry + (input.direction === 'buy' ? 1 : -1) * risk * input.rr;
  if (![entry, input.stopLoss, risk, input.rr, takeProfit].every(value => Number.isFinite(value) && value > 0)
    || (input.direction === 'buy' ? takeProfit <= entry : takeProfit >= entry)) return null;
  return {
    id: text(input.id ?? `${input.analyzerId}:${input.kind}:${input.direction}:${candle.time}`),
    analyzerId: text(input.analyzerId, 80), kind: text(input.kind, 80), direction: input.direction,
    barIndex: input.barIndex, time: candle.time, entry, stopLoss: input.stopLoss, takeProfit,
    score: finite(input.score, 0, 100), reason: text(input.reason, 1000),
  };
}

export function emptyAnalysis(candles: readonly Candle[]): AnalysisResult {
  return { asOf: candles.at(-1)?.time ?? null, signals: [], overlays: [], score: 0, direction: 'neutral' };
}

/** Validate and copy plugin output at a domain boundary. An overlay's origin may
 * precede its confirmation; its detection timestamp must identify an observed bar.
 */
export function validateAnalysisResult(input: unknown, candles: readonly Candle[], analyzerId: string): AnalysisResult {
  const result = record(input), lastIndex = candles.length - 1, last = candles[lastIndex];
  if (result.asOf !== (last?.time ?? null) || !Array.isArray(result.signals) || !Array.isArray(result.overlays)
    || result.signals.length > MAX_ANALYSIS_CANDLES * 2 || result.overlays.length > MAX_ANALYSIS_CANDLES * 20) fail();
  const score = finite(result.score, 0, 100);
  if (!['bullish', 'bearish', 'neutral'].includes(result.direction as string)) fail();
  const signalIds = new Set<string>(), overlayIds = new Set<string>();
  const signals: AnalysisSignal[] = result.signals.map(value => {
    const signal = record(value), id = text(signal.id);
    if (!last || signalIds.has(id) || signal.analyzerId !== analyzerId || signal.barIndex !== lastIndex
      || signal.time !== last.time || signal.entry !== last.close || !['buy', 'sell'].includes(signal.direction as string)) fail();
    signalIds.add(id);
    const entry = positive(signal.entry), stopLoss = positive(signal.stopLoss), takeProfit = positive(signal.takeProfit);
    if (signal.direction === 'buy' ? !(stopLoss < entry && entry < takeProfit) : !(takeProfit < entry && entry < stopLoss)) fail();
    if (![Math.abs(entry - stopLoss), Math.abs(takeProfit - entry)].every(value => Number.isFinite(value) && value > 0)) fail();
    return { id, analyzerId, kind: text(signal.kind, 80), direction: signal.direction as SignalDirection,
      barIndex: lastIndex, time: last.time, entry, stopLoss, takeProfit, score: finite(signal.score, 0, 100), reason: text(signal.reason, 1000) };
  });
  const overlays: AnalysisOverlay[] = result.overlays.map(value => {
    const overlay = record(value), id = text(overlay.id);
    if (!last || overlayIds.has(id)) fail(); overlayIds.add(id);
    const detectedIndex = integer(overlay.detectedIndex, 0, lastIndex);
    if (overlay.detectedAt !== candles[detectedIndex].time) fail();
    const base = { id, kind: text(overlay.kind, 80), label: text(overlay.label, 300), detectedIndex, detectedAt: candles[detectedIndex].time };
    if (overlay.type === 'marker') {
      const time = finite(overlay.time, candles[0].time, base.detectedAt);
      if (!['bullish', 'bearish', 'neutral'].includes(overlay.direction as string)) fail();
      return { ...base, type: 'marker', time, price: positive(overlay.price), direction: overlay.direction as AnalysisResult['direction'] };
    }
    const fromTime = finite(overlay.fromTime, candles[0].time, base.detectedAt), toTime = finite(overlay.toTime, fromTime, last.time);
    const active = boolean(overlay.active);
    if (overlay.type === 'level') return { ...base, type: 'level', fromTime, toTime, active, price: positive(overlay.price), touches: integer(overlay.touches, 0, MAX_ANALYSIS_CANDLES) };
    if (overlay.type !== 'zone') fail();
    const low = positive(overlay.low), high = positive(overlay.high); if (low >= high) fail();
    return { ...base, type: 'zone', fromTime, toTime, active, low, high };
  });
  return { asOf: last?.time ?? null, signals, overlays, score, direction: result.direction as AnalysisResult['direction'] };
}

/** Clones prevent a plugin from mutating a caller's historical feed. */
export function snapshotCandles(candles: readonly Candle[]): readonly Candle[] {
  validateCandles(candles);
  return Object.freeze(candles.map(candle => Object.freeze({ time: candle.time, open: candle.open, high: candle.high, low: candle.low, close: candle.close, volume: candle.volume })));
}
export function snapshotAnalyzerOptions(input?: AnalyzerOptions): AnalyzerOptions {
  const resolved = resolveAnalyzerOptions(input);
  // Preserve omissions: analyzer-specific defaults (e.g. ICT killzone gating)
  // must not be overwritten by the shared option validator's generic defaults.
  const options: Record<string, unknown> = {};
  for (const key of Object.keys(input ?? {})) if ((input as Record<string, unknown>)[key] !== undefined) {
    options[key] = resolved[key as keyof ResolvedAnalyzerOptions];
  }
  if (options.blackouts) { (options.blackouts as { from: number; to: number }[]).forEach(item => Object.freeze(item)); Object.freeze(options.blackouts); }
  if (options.sessions) {
    Object.freeze(resolved.sessions.asia); Object.freeze(resolved.sessions.london); Object.freeze(resolved.sessions.newYork);
    Object.freeze(resolved.sessions);
  }
  return Object.freeze(options) as AnalyzerOptions;
}
