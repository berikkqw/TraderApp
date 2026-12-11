import { chartTimeframes, timeframeSeconds, type ChartTimeframe, type HistoricalCandlesRequest, type MarketProviderId, type MarketSelection } from '../../shared/charts.js';
import { object } from '../broker-security.js';

export function providerId(value: unknown): MarketProviderId {
  if (value !== 'binance' && value !== 'forex') throw new Error('VALIDATION_ERROR');
  return value;
}
export function marketSymbol(value: unknown, provider: MarketProviderId): string {
  if (typeof value !== 'string') throw new Error('VALIDATION_ERROR');
  const symbol = value.trim().toUpperCase();
  if (!(provider === 'binance' ? /^[A-Z0-9]{2,32}$/ : /^[A-Z0-9][A-Z0-9._/-]{0,31}$/).test(symbol)) throw new Error('VALIDATION_ERROR');
  return symbol;
}
export function timeframe(value: unknown): ChartTimeframe {
  if (!(chartTimeframes as readonly unknown[]).includes(value)) throw new Error('VALIDATION_ERROR');
  return value as ChartTimeframe;
}
export function selection(request: unknown, extra: string[] = []): MarketSelection {
  const row = object(request, ['provider', 'symbol', 'timeframe', ...extra]);
  const provider = providerId(row.provider);
  return { provider, symbol: marketSymbol(row.symbol, provider), timeframe: timeframe(row.timeframe) };
}
export function historicalRange(symbol: unknown, interval: unknown, from: unknown, to: unknown, provider: MarketProviderId): Omit<HistoricalCandlesRequest, 'provider'> {
  const normalized = marketSymbol(symbol, provider), frame = timeframe(interval);
  if (typeof from !== 'number' || typeof to !== 'number' || !Number.isSafeInteger(from) || !Number.isSafeInteger(to)
    || from < 0 || to > 4133980799 || from >= to || Math.ceil((to - from) / timeframeSeconds[frame]) > 5000) throw new Error('VALIDATION_ERROR');
  return { symbol: normalized, timeframe: frame, from, to };
}
