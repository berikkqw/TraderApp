import type { Candle, ChartTimeframe, MarketDataEvent, MarketSymbol } from '../../shared/charts.js';
import type { MarketDataProvider } from './provider.js';
import { historicalRange, marketSymbol, timeframe } from './validation.js';

export interface ForexOptions { fetch?: typeof globalThis.fetch }
const intervals: Record<ChartTimeframe, string> = { M1: '1min', M5: '5min', M15: '15min', H1: '1h', H4: '4h', D1: '1day' };
function pair(symbol: string): string { const s = symbol.replace(/[^A-Z0-9]/gi, '').toUpperCase(); return s.length === 6 ? `${s.slice(0, 3)}/${s.slice(3)}` : s; }

export class ForexProvider implements MarketDataProvider {
  private readonly fetcher: typeof globalThis.fetch;
  private quotaKey: string | null = null;
  private blockedUntil = 0;
  private quotaError = 'RATE_LIMITED';
  constructor(private readonly getApiKey: () => string | null, options: ForexOptions = {}) { this.fetcher = options.fetch ?? globalThis.fetch; }
  async listSymbols(): Promise<MarketSymbol[]> {
    return [
      { symbol: 'EURUSD', baseAsset: 'EUR', quoteAsset: 'USD' },
      { symbol: 'GBPUSD', baseAsset: 'GBP', quoteAsset: 'USD' },
      { symbol: 'USDJPY', baseAsset: 'USD', quoteAsset: 'JPY' },
      { symbol: 'XAUUSD', baseAsset: 'XAU', quoteAsset: 'USD' },
      { symbol: 'US30', baseAsset: 'US30', quoteAsset: 'USD' },
      { symbol: 'NAS100', baseAsset: 'NAS100', quoteAsset: 'USD' },
    ];
  }
  async getHistoricalCandles(symbol: string, interval: ChartTimeframe, from: number, to: number): Promise<Candle[]> {
    const range = historicalRange(symbol, interval, from, to, 'forex'); const apiKey = this.getApiKey(); if (!apiKey) throw new Error('API_KEY_REQUIRED');
    if (apiKey !== this.quotaKey) { this.quotaKey = apiKey; this.blockedUntil = 0; }
    if (Date.now() < this.blockedUntil) throw new Error(this.quotaError);
    const url = new URL('https://api.twelvedata.com/time_series'); url.search = new URLSearchParams({ symbol: pair(range.symbol), interval: intervals[range.timeframe], start_date: new Date(from * 1000).toISOString(), end_date: new Date(to * 1000).toISOString(), outputsize: '5000', timezone: 'UTC', apikey: apiKey }).toString();
    let response: Response; try { response = await this.fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(12_000) }); } catch { throw new Error('NETWORK_ERROR'); }
    let payload: unknown; try { payload = await response.json(); } catch { throw new Error('INVALID_RESPONSE'); }
    if (!payload || typeof payload !== 'object') throw new Error('INVALID_RESPONSE'); const body = payload as { status?: unknown; code?: unknown; message?: unknown; values?: unknown };
    if (!response.ok || body.status === 'error') {
      const code = typeof body.code === 'number' ? body.code : response.status;
      const message = typeof body.message === 'string' ? body.message.toLowerCase() : '';
      if (code === 429) {
        const daily = /daily|per day|a day|day limit/.test(message);
        const error = daily ? 'DAILY_LIMIT_REACHED' : 'RATE_LIMITED';
        if (apiKey === this.quotaKey) {
          const until = daily ? (Math.floor(Date.now() / 86400000) + 1) * 86400000 + 5000 : Date.now() + 65000;
          if (until > this.blockedUntil) { this.blockedUntil = until; this.quotaError = error; }
        }
        throw new Error(error);
      }
      if (code === 401 || message.includes('api key')) throw new Error('API_KEY_REQUIRED');
      if (code === 403) throw new Error('FOREX_ACCESS_DENIED');
      throw new Error('PROVIDER_UNAVAILABLE');
    }
    if (!Array.isArray(body.values)) throw new Error('INVALID_RESPONSE'); const candles: Candle[] = [];
    for (const value of body.values) {
      if (!value || typeof value !== 'object') throw new Error('INVALID_RESPONSE');
      const row = value as Record<string, unknown>;
      // timezone=UTC responses have no suffix. Never interpret these as local time.
      if (typeof row.datetime !== 'string' || !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/.test(row.datetime)) throw new Error('INVALID_RESPONSE');
      const time = Date.parse(`${row.datetime.replace(' ', 'T')}${row.datetime.length === 10 ? 'T00:00:00' : ''}Z`) / 1000;
      const n = ['open', 'high', 'low', 'close'].map(key => Number(row[key]));
      if (!Number.isFinite(time) || !n.every(value => Number.isFinite(value) && value > 0) || n[1] < Math.max(n[0], n[3], n[2]) || n[2] > Math.min(n[0], n[3])) throw new Error('INVALID_RESPONSE');
      if (time >= from && time < to) candles.push({ time, open: n[0], high: n[1], low: n[2], close: n[3], volume: Number(row.volume) || 0 });
    }
    candles.sort((a, b) => a.time - b.time); return candles;
  }
  subscribeCandles(symbol: string, interval: ChartTimeframe, _callback: (event: MarketDataEvent) => void): () => void {
    marketSymbol(symbol, 'forex'); timeframe(interval);
    throw new Error(this.getApiKey() ? 'FOREX_NOT_IMPLEMENTED' : 'API_KEY_REQUIRED');
  }
}
