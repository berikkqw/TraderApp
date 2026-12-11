import type Database from 'better-sqlite3';
import { marketAssets, type MarketAsset, type MarketError, type MarketHistory, type MarketQuote, type MarketRange, type MarketSnapshot, type PricePoint } from '../shared/markets.js';
import { observedDailyChange, parseFredCsv, percentChange } from '../src/domain/marketQuotes.js';

const cryptoAssets = marketAssets.filter(asset => asset.source === 'binance');
const metalAssets = marketAssets.filter(asset => asset.source === 'goldapi');
const dailyAssets = marketAssets.filter(asset => asset.source === 'fred');
const errors = new Set(['NETWORK_ERROR','RATE_LIMITED','INVALID_RESPONSE','INVALID_REQUEST','UNAVAILABLE']);
function errorCode(error: unknown): MarketError { return error instanceof Error && errors.has(error.message) ? error.message as MarketError : 'NETWORK_ERROR'; }
function number(value: unknown, positive = true): number {
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') throw new Error('INVALID_RESPONSE');
  const result = Number(value);
  if (!Number.isFinite(result) || (positive && result <= 0)) throw new Error('INVALID_RESPONSE');
  return result;
}
function empty(asset: MarketAsset): MarketQuote {
  return { id: asset.id, price: null, changePercent: null, changeBasis: asset.source === 'fred' ? 'previousObservation' : '24h', asOf: null, fetchedAt: null,
    high: null, low: null, volume: null, points: [], historyKind: asset.source === 'binance' ? 'hourly' : asset.source === 'goldapi' ? 'observed' : 'daily', error: null };
}
export class MarketOverview {
  private quotes = new Map<string, MarketQuote>();
  private expires = new Map<string, number>();
  private pending: Promise<MarketSnapshot> | null = null;
  private histories = new Map<string, { expires: number; points: PricePoint[] }>();
  private pendingHistories = new Map<string, Promise<MarketHistory>>();
  constructor(private readonly db: Database.Database, private readonly fetcher: typeof fetch = globalThis.fetch, private readonly now: () => number = Date.now) {
    for (const asset of marketAssets) {
      try {
        const row = db.prepare('SELECT payload_json FROM market_quote_cache WHERE id=?').get(asset.id) as { payload_json: string } | undefined;
        if (row) this.quotes.set(asset.id, JSON.parse(row.payload_json) as MarketQuote);
      } catch { /* An unusable cached quote will be replaced from the provider. */ }
    }
  }
  private async text(url: URL): Promise<string> {
    if (url.protocol !== 'https:' || !['data-api.binance.vision','api.gold-api.com','fred.stlouisfed.org'].includes(url.hostname)) throw new Error('INVALID_REQUEST');
    const response = await this.fetcher(url, { signal: AbortSignal.timeout(12000), redirect: 'error' });
    if (!response.ok) { await response.body?.cancel(); throw new Error(response.status === 429 || response.status === 418 ? 'RATE_LIMITED' : 'UNAVAILABLE'); }
    const reader = response.body?.getReader();
    if (!reader) throw new Error('INVALID_RESPONSE');
    let size = 0; const chunks: Uint8Array[] = [];
    try {
      while (true) { const value = await reader.read(); if (value.done) break; size += value.value.byteLength; if (size > 2 * 1024 * 1024) { await reader.cancel(); throw new Error('INVALID_RESPONSE'); } chunks.push(value.value); }
    } finally { reader.releaseLock(); }
    return Buffer.concat(chunks).toString('utf8');
  }
  private async json(url: URL): Promise<unknown> {
    const body = await this.text(url); try { return JSON.parse(body) as unknown; } catch { throw new Error('INVALID_RESPONSE'); }
  }
  private save(quote: MarketQuote) {
    this.db.prepare('INSERT INTO market_quote_cache(id,payload_json) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET payload_json=excluded.payload_json').run(quote.id, JSON.stringify(quote));
    this.quotes.set(quote.id, quote);
  }
  private fail(assets: readonly MarketAsset[], error: unknown) {
    for (const asset of assets) this.quotes.set(asset.id, { ...(this.quotes.get(asset.id) ?? empty(asset)), error: errorCode(error) });
  }
  async snapshot(request: unknown): Promise<MarketSnapshot> {
    if (request !== undefined) throw new Error('INVALID_REQUEST');
    this.pending ??= this.refresh();
    try { return await this.pending; } finally { this.pending = null; }
  }
  private async refresh(): Promise<MarketSnapshot> {
    await Promise.all([
      this.group('crypto', 30000, cryptoAssets, () => this.crypto()),
      ...metalAssets.map(asset => this.group(asset.id, 30000, [asset], () => this.metal(asset))),
      this.group('daily', 3600000, dailyAssets, () => this.daily()),
    ]);
    return { quotes: marketAssets.map(asset => this.quotes.get(asset.id) ?? empty(asset)), fetchedAt: new Date(this.now()).toISOString() };
  }
  private async group(key: string, ttl: number, assets: readonly MarketAsset[], operation: () => Promise<void>) {
    if ((this.expires.get(key) ?? 0) > this.now()) return;
    try { await operation(); this.expires.set(key, this.now() + ttl); }
    catch (error) { this.fail(assets, error); this.expires.set(key, this.now() + 30000); }
  }
  private async crypto() {
    const url = new URL('https://data-api.binance.vision/api/v3/ticker/24hr');
    url.searchParams.set('symbols', JSON.stringify(cryptoAssets.map(asset => asset.remote)));
    const payload = await this.json(url);
    if (!Array.isArray(payload)) throw new Error('INVALID_RESPONSE');
    const fetchedAt = new Date(this.now()).toISOString();
    await Promise.all(cryptoAssets.map(async asset => {
      try {
        const row = payload.find(item => item?.symbol === asset.remote) as Record<string, unknown> | undefined;
        if (!row) throw new Error('INVALID_RESPONSE');
        const closeTime = number(row.closeTime);
        if (closeTime > this.now() + 60000) throw new Error('INVALID_RESPONSE');
        let points = this.quotes.get(asset.id)?.points ?? [];
        const sparkKey = `${asset.id}:spark`;
        if ((this.expires.get(sparkKey) ?? 0) <= this.now()) {
          try { points = await this.klines(asset, '1h', 25); this.expires.set(sparkKey, this.now() + 300000); } catch { /* Price and 24h stats remain usable without a sparkline. */ }
        }
        this.save({ ...empty(asset), price: number(row.lastPrice), changePercent: number(row.priceChangePercent, false), high: number(row.highPrice), low: number(row.lowPrice),
          volume: number(row.quoteVolume, false), asOf: new Date(closeTime).toISOString(), fetchedAt, points });
      } catch (error) { this.fail([asset], error); }
    }));
  }
  private async klines(asset: MarketAsset, interval: string, limit: number): Promise<PricePoint[]> {
    const url = new URL('https://data-api.binance.vision/api/v3/klines'); url.search = new URLSearchParams({ symbol: asset.remote, interval, limit: String(limit) }).toString();
    const payload = await this.json(url);
    if (!Array.isArray(payload) || payload.length > limit) throw new Error('INVALID_RESPONSE');
    const points = payload.map(row => {
      if (!Array.isArray(row) || row.length < 5) throw new Error('INVALID_RESPONSE');
      const time = number(row[0]) / 1000; if (time > this.now() / 1000 + 60) throw new Error('INVALID_RESPONSE');
      return { time, value: number(row[4]) };
    });
    if (points.some((point, index) => index > 0 && point.time <= points[index - 1]!.time)) throw new Error('INVALID_RESPONSE');
    return points;
  }
  private observations(id: string, since: number): PricePoint[] {
    return this.db.prepare('SELECT time,value FROM market_price_observations WHERE id=? AND time>=? ORDER BY time').all(id, since) as PricePoint[];
  }
  private async metal(asset: MarketAsset) {
    const payload = await this.json(new URL(`https://api.gold-api.com/price/${asset.remote}`)) as Record<string, unknown>;
    if (!payload || payload.symbol !== asset.remote || (payload.currency !== undefined && payload.currency !== 'USD') || typeof payload.updatedAt !== 'string') throw new Error('INVALID_RESPONSE');
    const time = Date.parse(payload.updatedAt) / 1000;
    if (!Number.isFinite(time) || time <= 0 || time > this.now() / 1000 + 60) throw new Error('INVALID_RESPONSE');
    const point = { time: Math.floor(time / 60) * 60, value: number(payload.price) };
    this.db.prepare('INSERT INTO market_price_observations(id,time,value) VALUES (?,?,?) ON CONFLICT(id,time) DO UPDATE SET value=excluded.value').run(asset.id, point.time, point.value);
    this.db.prepare('DELETE FROM market_price_observations WHERE time<?').run(Math.floor(this.now() / 1000) - 32 * 86400);
    const points = this.observations(asset.id, point.time - 86700);
    this.save({ ...empty(asset), price: point.value, asOf: new Date(time * 1000).toISOString(), fetchedAt: new Date(this.now()).toISOString(),
      changePercent: observedDailyChange(points, point), points });
  }
  private async daily() {
    const url = new URL('https://fred.stlouisfed.org/graph/fredgraph.csv'); url.searchParams.set('id', dailyAssets.map(asset => asset.remote).join(','));
    const data = parseFredCsv(await this.text(url), dailyAssets.map(asset => asset.remote), this.now());
    for (const asset of dailyAssets) {
      const points = data[asset.remote]!.slice(-90), last = points.at(-1), previous = points.at(-2);
      if (!last) { this.fail([asset], new Error('UNAVAILABLE')); continue; }
      this.save({ ...empty(asset), price: last.value, asOf: new Date(last.time * 1000).toISOString(), fetchedAt: new Date(this.now()).toISOString(),
        changePercent: previous ? percentChange(previous.value, last.value) : null, points });
    }
  }
  async history(request: unknown): Promise<MarketHistory> {
    if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('INVALID_REQUEST');
    const row = request as { id: unknown; range: unknown };
    const asset = marketAssets.find(item => item.id === row.id);
    if (!asset || Object.keys(row).length !== 2 || (typeof row.range !== 'string' || !['day','week','month'].includes(row.range))) throw new Error('INVALID_REQUEST');
    const range = row.range as MarketRange, seconds = range === 'day' ? 86400 : range === 'week' ? 7 * 86400 : 30 * 86400;
    if (asset.source === 'goldapi') return { points: this.observations(asset.id, this.now() / 1000 - seconds), kind: 'observed', error: this.quotes.get(asset.id)?.error ?? null };
    if (asset.source === 'fred') return { points: (this.quotes.get(asset.id)?.points ?? []).filter(point => point.time >= this.now() / 1000 - seconds), kind: 'daily', error: this.quotes.get(asset.id)?.error ?? null };
    const key = `${asset.id}:${range}`;
    if ((this.histories.get(key)?.expires ?? 0) > this.now()) return { points: this.histories.get(key)!.points, kind: 'hourly', error: null };
    let pending = this.pendingHistories.get(key);
    if (!pending) {
      pending = (async (): Promise<MarketHistory> => {
        try {
          const points = await this.klines(asset, range === 'day' ? '5m' : range === 'week' ? '1h' : '4h', range === 'day' ? 288 : range === 'week' ? 168 : 180);
          this.histories.set(key, { points, expires: this.now() + 60000 }); return { points, kind: 'hourly', error: null };
        } catch (error) { return { points: this.histories.get(key)?.points ?? [], kind: 'hourly', error: errorCode(error) }; }
      })();
      this.pendingHistories.set(key, pending);
    }
    try { return await pending; } finally { this.pendingHistories.delete(key); }
  }
}
