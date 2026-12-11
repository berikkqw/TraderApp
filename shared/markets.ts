export type MarketGroup = 'crypto' | 'metals' | 'energy' | 'forex';
export type MarketRange = 'day' | 'week' | 'month';
export type QuoteSource = 'binance' | 'goldapi' | 'fred';
export interface MarketAsset { id: string; symbol: string; name: string; group: MarketGroup; source: QuoteSource; remote: string; currency: string; unit: 'coin' | 'ounce' | 'barrel' | 'mmbtu' | 'currency' }
export const marketAssets: readonly MarketAsset[] = [
  ...['BTC','ETH','BNB','SOL','XRP','ADA','DOGE','AVAX'].map((symbol, index) => ({ id: symbol.toLowerCase(), symbol, name: ['Bitcoin','Ethereum','BNB','Solana','XRP','Cardano','Dogecoin','Avalanche'][index]!, group: 'crypto' as const, source: 'binance' as const, remote: `${symbol}USDT`, currency: 'USDT', unit: 'coin' as const })),
  ...['XAU','XAG','XPT','XPD'].map((symbol, index) => ({ id: symbol.toLowerCase(), symbol, name: ['gold','silver','platinum','palladium'][index]!, group: 'metals' as const, source: 'goldapi' as const, remote: symbol, currency: 'USD', unit: 'ounce' as const })),
  { id: 'wti', symbol: 'WTI', name: 'wti', group: 'energy', source: 'fred', remote: 'DCOILWTICO', currency: 'USD', unit: 'barrel' },
  { id: 'brent', symbol: 'BRENT', name: 'brent', group: 'energy', source: 'fred', remote: 'DCOILBRENTEU', currency: 'USD', unit: 'barrel' },
  { id: 'gas', symbol: 'NG', name: 'gas', group: 'energy', source: 'fred', remote: 'DHHNGSP', currency: 'USD', unit: 'mmbtu' },
  { id: 'eurusd', symbol: 'EUR/USD', name: 'eurusd', group: 'forex', source: 'fred', remote: 'DEXUSEU', currency: 'USD', unit: 'currency' },
  { id: 'gbpusd', symbol: 'GBP/USD', name: 'gbpusd', group: 'forex', source: 'fred', remote: 'DEXUSUK', currency: 'USD', unit: 'currency' },
  { id: 'usdjpy', symbol: 'USD/JPY', name: 'usdjpy', group: 'forex', source: 'fred', remote: 'DEXJPUS', currency: 'JPY', unit: 'currency' },
];
export interface PricePoint { time: number; value: number }
export type MarketError = 'NETWORK_ERROR' | 'RATE_LIMITED' | 'INVALID_RESPONSE' | 'INVALID_REQUEST' | 'UNAVAILABLE';
export interface MarketQuote {
  id: string; price: number | null; changePercent: number | null;
  changeBasis: '24h' | 'previousObservation'; asOf: string | null; fetchedAt: string | null;
  high: number | null; low: number | null; volume: number | null;
  points: PricePoint[]; historyKind: 'hourly' | 'observed' | 'daily'; error: MarketError | null;
}
export interface MarketSnapshot { quotes: MarketQuote[]; fetchedAt: string }
export interface MarketHistory { points: PricePoint[]; kind: MarketQuote['historyKind']; error: MarketError | null }
export type MarketResult<T> = { ok: true; value: T } | { ok: false; error: MarketError };
