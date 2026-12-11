import type { SessionSettings } from './archive.js';

export type MarketProviderId = 'binance' | 'forex';
export const chartTimeframes = ['M1', 'M5', 'M15', 'H1', 'H4', 'D1'] as const;
export type ChartTimeframe = typeof chartTimeframes[number];
export const timeframeSeconds: Record<ChartTimeframe, number> = { M1: 60, M5: 300, M15: 900, H1: 3600, H4: 14400, D1: 86400 };
/** UTC Unix seconds; prices are in the instrument's quote currency. */
export interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number }
export interface MarketSymbol { symbol: string; baseAsset: string; quoteAsset: string }
export interface MarketSelection { provider: MarketProviderId; symbol: string; timeframe: ChartTimeframe }
export interface HistoricalCandlesRequest extends MarketSelection { from: number; to: number }
export type MarketConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'error';
export type ChartError = 'DAILY_LIMIT_REACHED' | 'FOREX_ACCESS_DENIED' | 'VALIDATION_ERROR' | 'NETWORK_ERROR' | 'RATE_LIMITED' | 'PROVIDER_UNAVAILABLE' | 'INVALID_RESPONSE' | 'API_KEY_REQUIRED' | 'FOREX_NOT_IMPLEMENTED' | 'ENCRYPTION_UNAVAILABLE' | 'DRAWING_NOT_FOUND' | 'DRAWING_CONFLICT' | 'DRAWING_LIMIT' | 'SUBSCRIPTION_LIMIT' | 'CHART_FAILED';
export type ChartResult<T> = { ok: true; value: T } | { ok: false; error: ChartError };
/** closed is provider-confirmed completion, never inferred from a renderer timer. */
export type MarketDataEvent = { type: 'candle'; candle: Candle; closed: boolean } | { type: 'status'; status: MarketConnectionStatus; error?: ChartError };
export interface ChartStreamEvent { subscriptionId: string; event: MarketDataEvent }
export interface ChartSubscribeRequest extends MarketSelection { subscriptionId: string }
export interface ChartSettings { forexApiKeyConfigured: boolean; forexStub: true }
export interface ChartContext { sessions: SessionSettings; settings: ChartSettings }

export type DrawingKind = 'horizontal' | 'trend' | 'rectangle' | 'text' | 'fib';
export interface DrawingPoint { time: number; price: number }
export interface ChartDrawingInput { provider: MarketProviderId; symbol: string; kind: DrawingKind; points: DrawingPoint[]; text: string; color: string }
export interface ChartDrawing extends ChartDrawingInput { id: string; createdAt: string; updatedAt: string }
export interface ChartDrawingUpdate extends ChartDrawingInput { id: string; updatedAt: string }
export interface ChartDrawingKey { provider: MarketProviderId; symbol: string }
export interface ChartRevision { id: string; updatedAt: string }
export interface ChartOpenTrade { id: string; accountId: string; accountName: string; symbol: string; side: 'buy' | 'sell'; entry: number; stopLoss: number | null; takeProfit: number | null; lots: number; floatingPnlMinor: number | null; currency: string; source: 'manual' | 'mt5' | 'import' }
