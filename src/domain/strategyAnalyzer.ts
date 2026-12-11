import type { Candle } from '../../shared/charts.js';
import type { SessionSettings } from '../../shared/archive.js';

export type { Candle } from '../../shared/charts.js';
export type AnalysisDirection = 'bullish' | 'bearish' | 'neutral';
export type SignalDirection = 'buy' | 'sell';

/** A period (unix seconds, inclusive) in which new entries are blocked, e.g. around high-impact news. */
export interface NewsBlackout { from: number; to: number }

/** All distances are absolute quote-price units, not pips or percentages. */
export interface AnalyzerOptions {
  rr?: number;
  swingLeft?: number;
  swingRight?: number;
  levelTolerance?: number;
  minTouches?: number;
  breakoutBuffer?: number;
  stopBuffer?: number;
  minGap?: number;
  orderBlockLookback?: number;
  rangeLookback?: number;
  sessions?: SessionSettings;
  requireKillzone?: boolean;
  blackouts?: readonly NewsBlackout[];
}
export type ResolvedAnalyzerOptions = Required<AnalyzerOptions>;

/** A setup discovered at the CLOSE of barIndex. time identifies that candle's
 * open timestamp; entry is its reference closing price, never a historical fill.
 * Built-ins emit only signals newly detected on the final supplied closed bar.
 */
export interface AnalysisSignal {
  id: string;
  analyzerId: string;
  kind: string;
  direction: SignalDirection;
  barIndex: number;
  time: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  /** Heuristic confluence score (0–100), not a probability. */
  score: number;
  reason: string;
}
interface OverlayBase {
  id: string;
  kind: string;
  label: string;
  /** When this information first became observable, even if anchored earlier. */
  detectedIndex: number;
  detectedAt: number;
}
export interface AnalysisLevel extends OverlayBase {
  type: 'level'; price: number; fromTime: number; toTime: number;
  touches: number; active: boolean;
}
export interface AnalysisZone extends OverlayBase {
  type: 'zone'; low: number; high: number; fromTime: number; toTime: number; active: boolean;
}
export interface AnalysisMarker extends OverlayBase {
  type: 'marker'; time: number; price: number; direction: AnalysisDirection;
}
export type AnalysisOverlay = AnalysisLevel | AnalysisZone | AnalysisMarker;
export interface AnalysisResult {
  asOf: number | null;
  signals: AnalysisSignal[];
  overlays: AnalysisOverlay[];
  score: number;
  direction: AnalysisDirection;
}

/** Deterministic, stateless closed-candle analysis. Implementations must neither
 * mutate inputs nor retain state between calls, and must use no clock/network.
 * Only the supplied chronological prefix is available during a backtest.
 */
export interface StrategyAnalyzer {
  readonly id: string;
  readonly name: string;
  analyze(candles: readonly Candle[], options?: AnalyzerOptions): AnalysisResult;
}

export interface ConfirmedSwing {
  kind: 'high' | 'low'; index: number; time: number; price: number;
  confirmedIndex: number; confirmedAt: number;
}
