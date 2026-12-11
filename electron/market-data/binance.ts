import { timeframeSeconds, type Candle, type ChartError, type ChartTimeframe, type MarketDataEvent, type MarketSymbol } from '../../shared/charts.js';
import type { MarketDataProvider } from './provider.js';
import { historicalRange, marketSymbol, timeframe } from './validation.js';

const intervals: Record<ChartTimeframe, string> = { M1: '1m', M5: '5m', M15: '15m', H1: '1h', H4: '4h', D1: '1d' };
// Official key-free, market-data-only endpoints documented by Binance Spot API.
const rest = 'https://data-api.binance.vision/api/v3/';
const stream = 'wss://data-stream.binance.vision:443/ws/';
export interface MarketSocket {
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
  onclose: (() => void) | null;
  close(): void;
}
export interface BinanceOptions {
  fetch?: typeof globalThis.fetch;
  socket?: (url: string) => MarketSocket;
}
function price(value: unknown, zero = false): number {
  if ((typeof value !== 'string' || !value.trim()) && typeof value !== 'number') throw new Error('INVALID_RESPONSE');
  const number = Number(value);
  if (!Number.isFinite(number) || (zero ? number < 0 : number <= 0)) throw new Error('INVALID_RESPONSE');
  return number;
}
function candle(values: unknown[], interval: ChartTimeframe): Candle {
  const [milliseconds, o, h, l, c, v] = values;
  if (typeof milliseconds !== 'number' || !Number.isSafeInteger(milliseconds) || milliseconds < 0 || milliseconds > 4133980799_000 || milliseconds % (timeframeSeconds[interval] * 1000) !== 0) throw new Error('INVALID_RESPONSE');
  const result = { time: milliseconds / 1000, open: price(o), high: price(h), low: price(l), close: price(c), volume: price(v, true) };
  if (result.high < Math.max(result.open, result.close, result.low) || result.low > Math.min(result.open, result.close)) throw new Error('INVALID_RESPONSE');
  return result;
}

export class BinanceProvider implements MarketDataProvider {
  private readonly fetcher: typeof globalThis.fetch;
  private readonly socketFactory: (url: string) => MarketSocket;
  private symbols: { data: MarketSymbol[]; expires: number } | null = null;
  private pendingSymbols: Promise<MarketSymbol[]> | null = null;
  constructor(options: BinanceOptions = {}) {
    this.fetcher = options.fetch ?? globalThis.fetch;
    this.socketFactory = options.socket ?? (url => new globalThis.WebSocket(url) as unknown as MarketSocket);
  }
  private async json(url: URL): Promise<unknown> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      let retryable = true;
      try {
        const response = await this.fetcher(url, { signal: controller.signal, redirect: 'error' });
        if (!response.ok) {
          try { await response.body?.cancel(); } catch { /* Discard provider diagnostics. */ }
          if (response.status === 418 || response.status === 429) throw new Error('RATE_LIMITED');
          retryable = response.status >= 500; throw new Error('PROVIDER_UNAVAILABLE');
        }
        const limit = 20 * 1024 * 1024;
        let body: string;
        if (response.body) {
          const reader = response.body.getReader(), chunks: Uint8Array[] = []; let bytes = 0;
          try {
            while (true) {
              const item = await reader.read(); if (item.done) break;
              bytes += item.value.byteLength;
              if (bytes > limit) { await reader.cancel(); throw new Error('INVALID_RESPONSE'); }
              chunks.push(item.value);
            }
          } finally { reader.releaseLock(); }
          body = Buffer.concat(chunks).toString('utf8');
        } else {
          body = await response.text();
          if (Buffer.byteLength(body, 'utf8') > limit) throw new Error('INVALID_RESPONSE');
        }
        try { return JSON.parse(body) as unknown; } catch { throw new Error('INVALID_RESPONSE'); }
      } catch (error) {
        const code = error instanceof Error && ['RATE_LIMITED', 'PROVIDER_UNAVAILABLE', 'INVALID_RESPONSE'].includes(error.message) ? error.message : 'NETWORK_ERROR';
        // eslint-disable-next-line preserve-caught-error -- Public provider errors expose stable codes without raw network diagnostics.
        if (attempt || !retryable || (code !== 'NETWORK_ERROR' && code !== 'PROVIDER_UNAVAILABLE')) throw new Error(code);
      } finally { clearTimeout(timer); }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    throw new Error('NETWORK_ERROR');
  }
  async listSymbols(): Promise<MarketSymbol[]> {
    if (this.symbols && this.symbols.expires > Date.now()) return this.symbols.data.map(row => ({ ...row }));
    this.pendingSymbols ??= this.fetchSymbols();
    const pending = this.pendingSymbols;
    try {
      const rows = await pending;
      this.symbols = { data: rows, expires: Date.now() + 5 * 60_000 };
      return rows.map(row => ({ ...row }));
    } finally { if (this.pendingSymbols === pending) this.pendingSymbols = null; }
  }
  private async fetchSymbols(): Promise<MarketSymbol[]> {
    const url = new URL('exchangeInfo', rest); url.searchParams.set('permissions', 'SPOT'); url.searchParams.set('showPermissionSets', 'false');
    const payload = await this.json(url) as { symbols?: unknown };
    if (!payload || !Array.isArray(payload.symbols) || payload.symbols.length > 20_000) throw new Error('INVALID_RESPONSE');
    const rows: MarketSymbol[] = [], seen = new Set<string>();
    for (const value of payload.symbols) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('INVALID_RESPONSE');
      const row = value as Record<string, unknown>;
      if (row.status !== 'TRADING' || row.isSpotTradingAllowed === false) continue;
      if (typeof row.symbol !== 'string' || typeof row.baseAsset !== 'string' || typeof row.quoteAsset !== 'string' || seen.has(row.symbol)) throw new Error('INVALID_RESPONSE');
      // Binance also lists Unicode assets. Keep this app's conservative symbol
      // contract without rejecting otherwise usable markets in the catalog.
      if (!/^[A-Z0-9]{2,32}$/.test(row.symbol) || !/^[A-Z0-9]{1,20}$/.test(row.baseAsset) || !/^[A-Z0-9]{1,20}$/.test(row.quoteAsset)) continue;
      seen.add(row.symbol); rows.push({ symbol: row.symbol, baseAsset: row.baseAsset, quoteAsset: row.quoteAsset });
    }
    rows.sort((a, b) => a.symbol.localeCompare(b.symbol));
    return rows;
  }
  async getHistoricalCandles(symbol: string, interval: ChartTimeframe, from: number, to: number): Promise<Candle[]> {
    const range = historicalRange(symbol, interval, from, to, 'binance');
    const output: Candle[] = []; let cursor = from * 1000;
    for (let page = 0; page < 5; page++) {
      const url = new URL('klines', rest);
      url.search = new URLSearchParams({ symbol: range.symbol, interval: intervals[interval], startTime: String(cursor), endTime: String(to * 1000 - 1), limit: '1000' }).toString();
      const payload = await this.json(url);
      if (!Array.isArray(payload) || payload.length > 1000) throw new Error('INVALID_RESPONSE');
      if (payload.length === 0) break;
      for (const row of payload) {
        if (!Array.isArray(row) || row.length < 6) throw new Error('INVALID_RESPONSE');
        const parsed = candle(row, interval);
        if (parsed.time < from || parsed.time >= to || parsed.time * 1000 < cursor || (output.length && parsed.time <= output.at(-1)!.time)) throw new Error('INVALID_RESPONSE');
        output.push(parsed);
      }
      cursor = (output.at(-1)!.time + timeframeSeconds[interval]) * 1000;
      if (payload.length < 1000 || cursor >= to * 1000) break;
    }
    return output;
  }
  subscribeCandles(symbol: string, interval: ChartTimeframe, callback: (event: MarketDataEvent) => void): () => void {
    const normalized = marketSymbol(symbol, 'binance'), frame = timeframe(interval);
    let stopped = false, attempts = 0, socket: MarketSocket | null = null, lastTime = -1;
    let retryTimer: ReturnType<typeof setTimeout> | undefined, heartbeat: ReturnType<typeof setTimeout> | undefined;
    const emit = (event: MarketDataEvent) => { if (!stopped) { try { callback(event); } catch { /* Consumer failure must not leak a socket. */ } } };
    const close = () => {
      clearTimeout(heartbeat); heartbeat = undefined;
      if (socket) { const old = socket; socket = null; old.onopen = old.onmessage = old.onerror = old.onclose = null; try { old.close(); } catch { /* Already closed. */ } }
    };
    const fail = (error: ChartError) => {
      if (stopped || retryTimer) return;
      close();
      if (attempts >= 8) { emit({ type: 'status', status: 'error', error }); return; }
      emit({ type: 'status', status: 'reconnecting', error });
      if (stopped) return;
      const delay = Math.min(1000 * 2 ** attempts++, 30_000);
      retryTimer = setTimeout(() => { retryTimer = undefined; connect(); }, delay);
    };
    const armHeartbeat = () => { clearTimeout(heartbeat); heartbeat = setTimeout(() => fail('NETWORK_ERROR'), 45_000); };
    const connect = () => {
      if (stopped) return;
      emit({ type: 'status', status: attempts ? 'reconnecting' : 'connecting' });
      try { socket = this.socketFactory(`${stream}${normalized.toLowerCase()}@kline_${intervals[frame]}`); }
      catch { fail('NETWORK_ERROR'); return; }
      const current = socket; let live = false;
      heartbeat = setTimeout(() => fail('NETWORK_ERROR'), 15_000);
      current.onopen = () => { if (socket === current && !stopped) armHeartbeat(); };
      current.onmessage = event => {
        if (socket !== current || stopped) return;
        try {
          if (typeof event.data !== 'string' || event.data.length > 64_000) throw new Error('INVALID_RESPONSE');
          const payload = JSON.parse(event.data) as { e?: unknown; s?: unknown; k?: Record<string, unknown> };
          if (payload.e !== 'kline' || payload.s !== normalized || !payload.k || payload.k.s !== normalized || payload.k.i !== intervals[frame]) throw new Error('INVALID_RESPONSE');
          const k = payload.k, parsed = candle([k.t, k.o, k.h, k.l, k.c, k.v], frame);
          if (typeof k.x !== 'boolean') throw new Error('INVALID_RESPONSE');
          armHeartbeat(); attempts = 0;
          if (!live) { live = true; emit({ type: 'status', status: 'live' }); }
          if (parsed.time < lastTime) return;
          lastTime = parsed.time; emit({ type: 'candle', candle: parsed, closed: k.x });
        } catch { fail('INVALID_RESPONSE'); }
      };
      current.onerror = () => { if (socket === current) fail('NETWORK_ERROR'); };
      current.onclose = () => { if (socket === current) fail('NETWORK_ERROR'); };
    };
    connect();
    return () => { stopped = true; clearTimeout(retryTimer); retryTimer = undefined; close(); };
  }
}
