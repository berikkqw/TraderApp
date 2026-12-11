import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BinanceProvider, type MarketSocket } from './binance.js';
import { ForexProvider } from './forex.js';
import type { MarketDataEvent } from '../../shared/charts.js';

const row = (time: number, changes: unknown[] = []) => changes.length ? changes : [time * 1000, '100', '120', '90', '110', '42'];
const response = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), { status });
const fetcher = () => vi.fn<typeof fetch>();
class Socket implements MarketSocket {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  close = vi.fn();
  message(time = 60, override: Record<string, unknown> = {}) {
    this.onmessage?.({ data: JSON.stringify({ e: 'kline', s: 'BTCUSDT', k: { t: time * 1000, s: 'BTCUSDT', i: '1m', o: '100', h: '120', l: '90', c: '110', v: '42', x: false, ...override } }) });
  }
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('Binance public REST provider', () => {
  it('uses only the known key-free REST endpoint and paginates with an exclusive range end', async () => {
    const network = fetcher().mockResolvedValueOnce(response(Array.from({ length: 1000 }, (_, n) => row(n * 60)))).mockResolvedValueOnce(response([row(60_000)]));
    const provider = new BinanceProvider({ fetch: network });
    const candles = await provider.getHistoricalCandles(' btcusdt ', 'M1', 0, 60_060);
    expect(candles).toHaveLength(1001);
    expect(candles[0]).toEqual({ time: 0, open: 100, high: 120, low: 90, close: 110, volume: 42 });
    const first = new URL(String(network.mock.calls[0][0])), second = new URL(String(network.mock.calls[1][0]));
    expect(first.origin + first.pathname).toBe('https://data-api.binance.vision/api/v3/klines');
    expect(Object.fromEntries(first.searchParams)).toEqual({ symbol: 'BTCUSDT', interval: '1m', startTime: '0', endTime: '60059999', limit: '1000' });
    expect(second.searchParams.get('startTime')).toBe('60000000');
    expect(network.mock.calls[0][1]).toMatchObject({ redirect: 'error' });
    expect(network.mock.calls[0][1]?.headers).toBeUndefined();
  });
  it.each([['M1', '1m'], ['M5', '5m'], ['M15', '15m'], ['H1', '1h'], ['H4', '4h'], ['D1', '1d']] as const)('maps %s to Binance %s', async (frame, apiFrame) => {
    const network = fetcher().mockResolvedValue(response([]));
    expect(await new BinanceProvider({ fetch: network }).getHistoricalCandles('BTCUSDT', frame, 0, 60)).toEqual([]);
    expect(new URL(String(network.mock.calls[0][0])).searchParams.get('interval')).toBe(apiFrame);
  });
  it('rejects endpoint injection, oversized requests and invalid ranges before network access', async () => {
    const network = fetcher(), provider = new BinanceProvider({ fetch: network });
    for (const [symbol, frame, from, to] of [['BTCUSDT&url=other', 'M1', 0, 60], ['BTCUSDT', 'S1', 0, 60], ['BTCUSDT', 'M1', -1, 60], ['BTCUSDT', 'M1', 60, 60], ['BTCUSDT', 'M1', 0, 300001], ['BTCUSDT', 'M1', 0.5, 60]]) {
      await expect(provider.getHistoricalCandles(symbol as string, frame as 'M1', from as number, to as number)).rejects.toThrow('VALIDATION_ERROR');
    }
    expect(network).not.toHaveBeenCalled();
  });
  it('stops promptly for empty data and validates OHLC, timestamps and monotonic order', async () => {
    for (const payload of [null, {}, [row(0), row(0)], [row(60)], [[0, '', '120', '90', '110', '42']], [[0, '100', '99', '90', '110', '42']], [[1, '100', '120', '90', '110', '42']], [[0, '100', '120', '90', '110', '-1']]]) {
      const network = fetcher().mockResolvedValue(response(payload));
      await expect(new BinanceProvider({ fetch: network }).getHistoricalCandles('BTCUSDT', 'M1', 0, 60)).rejects.toThrow('INVALID_RESPONSE');
      expect(network).toHaveBeenCalledTimes(1);
    }
    const network = fetcher().mockResolvedValue(response([]));
    expect(await new BinanceProvider({ fetch: network }).getHistoricalCandles('BTCUSDT', 'M1', 0, 300000)).toEqual([]);
    expect(network).toHaveBeenCalledTimes(1);
  });
  it('filters unsupported markets and Unicode assets, caches and coalesces symbol requests', async () => {
    const symbol = (name: string, base: string, status = 'TRADING', spot = true) => ({ symbol: name, baseAsset: base, quoteAsset: 'USDT', status, isSpotTradingAllowed: spot });
    const network = fetcher().mockResolvedValue(response({ symbols: [symbol('ETHUSDT', 'ETH'), symbol('BTCUSDT', 'BTC'), symbol('HALTUSDT', 'HALT', 'BREAK'), symbol('NOSPOT', 'NO', 'TRADING', false), symbol('币安人生USDT', '币安人生')] }));
    const provider = new BinanceProvider({ fetch: network });
    const [a, b] = await Promise.all([provider.listSymbols(), provider.listSymbols()]);
    expect(a.map(value => value.symbol)).toEqual(['BTCUSDT', 'ETHUSDT']);
    expect(b).toEqual(a); a[0].symbol = 'MUTATED';
    expect((await provider.listSymbols())[0].symbol).toBe('BTCUSDT');
    expect(network).toHaveBeenCalledTimes(1);
    expect(new URL(String(network.mock.calls[0][0])).pathname).toBe('/api/v3/exchangeInfo');
    vi.advanceTimersByTime(300_000); network.mockResolvedValue(response({ symbols: [] })); await provider.listSymbols();
    expect(network).toHaveBeenCalledTimes(2);
  });
  it.each([418, 429, 400, 403, 451])('sanitizes HTTP %s without blindly retrying rate/auth/region errors', async status => {
    const network = fetcher().mockResolvedValue(response({ msg: 'server detail should not leak' }, status));
    await expect(new BinanceProvider({ fetch: network }).listSymbols()).rejects.toThrow(status === 418 || status === 429 ? 'RATE_LIMITED' : 'PROVIDER_UNAVAILABLE');
    expect(network).toHaveBeenCalledTimes(1);
  });
  it('retries transient server errors once with a bounded delay', async () => {
    const network = fetcher().mockResolvedValueOnce(response({}, 503)).mockResolvedValueOnce(response({ symbols: [] }));
    const pending = new BinanceProvider({ fetch: network }).listSymbols();
    await vi.advanceTimersByTimeAsync(250);
    expect(await pending).toEqual([]); expect(network).toHaveBeenCalledTimes(2);
  });
  it('times out unresponsive requests and sanitizes transport errors after one retry', async () => {
    const network = fetcher().mockImplementation((_url, options) => new Promise((_resolve, reject) => options?.signal?.addEventListener('abort', () => reject(new Error('private network address')))));
    const assertion = expect(new BinanceProvider({ fetch: network }).listSymbols()).rejects.toThrow('NETWORK_ERROR');
    await vi.advanceTimersByTimeAsync(24_250); await assertion;
    expect(network).toHaveBeenCalledTimes(2);
  });
  it('rejects non-JSON or oversized response bodies', async () => {
    const network = fetcher().mockResolvedValueOnce(new Response('invalid')).mockResolvedValueOnce(new Response(new Uint8Array(20 * 1024 * 1024 + 1)));
    const provider = new BinanceProvider({ fetch: network });
    await expect(provider.listSymbols()).rejects.toThrow('INVALID_RESPONSE');
    await expect(provider.listSymbols()).rejects.toThrow('INVALID_RESPONSE');
    expect(network).toHaveBeenCalledTimes(2);
  });
});

describe('Binance WebSocket lifecycle', () => {
  function setup() {
    const sockets: Socket[] = [], events: MarketDataEvent[] = [];
    const factory = vi.fn(() => { const socket = new Socket(); sockets.push(socket); return socket; });
    const provider = new BinanceProvider({ socket: factory });
    const stop = provider.subscribeCandles('BTCUSDT', 'M1', event => events.push(event));
    return { sockets, events, factory, stop };
  }
  it('streams validated candles using the known public socket and ignores older updates', () => {
    const { sockets, events, factory, stop } = setup();
    expect(factory).toHaveBeenCalledWith('wss://data-stream.binance.vision:443/ws/btcusdt@kline_1m');
    expect(events).toEqual([{ type: 'status', status: 'connecting' }]);
    sockets[0].onopen?.(); sockets[0].message(); sockets[0].message(120); sockets[0].message(60);
    expect(events.filter(event => event.type === 'status')).toEqual([{ type: 'status', status: 'connecting' }, { type: 'status', status: 'live' }]);
    expect(events.filter(event => event.type === 'candle')).toHaveLength(2);
    stop(); vi.advanceTimersByTime(300_000);
    expect(sockets[0].close).toHaveBeenCalledTimes(1); expect(sockets).toHaveLength(1);
  });
  it('forwards explicit candle-close confirmation separately from forming ticks', () => {
    const { sockets, events, stop } = setup();
    sockets[0].message(60, { x: false }); sockets[0].message(60, { x: true, c: '115' });
    expect(events.filter(event => event.type === 'candle').map(event => [event.closed, event.candle.close])).toEqual([[false, 110], [true, 115]]);
    sockets[0].message(120, { x: 'true' });
    expect(events.at(-1)).toMatchObject({ error: 'INVALID_RESPONSE' });
    stop();
  });
  it('reconnects with backoff and signals live again so consumers can fill historical gaps', () => {
    const { sockets, events, stop } = setup();
    sockets[0].onopen?.(); sockets[0].message(); sockets[0].onclose?.();
    expect(events.at(-1)).toMatchObject({ type: 'status', status: 'reconnecting', error: 'NETWORK_ERROR' });
    vi.advanceTimersByTime(999); expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1); expect(sockets).toHaveLength(2);
    sockets[1].onopen?.(); sockets[1].message(120);
    expect(events.filter(event => event.type === 'status' && event.status === 'live')).toHaveLength(2);
    stop();
  });
  it('times out a stalled handshake and an inactive established connection', () => {
    const { sockets, events, stop } = setup();
    vi.advanceTimersByTime(15_000);
    expect(events.at(-1)).toMatchObject({ status: 'reconnecting', error: 'NETWORK_ERROR' });
    vi.advanceTimersByTime(1000); sockets[1].onopen?.(); sockets[1].message();
    vi.advanceTimersByTime(45_000);
    expect(events.at(-1)).toMatchObject({ status: 'reconnecting' }); stop();
  });
  it('rejects mismatched symbol, timeframe, malformed OHLC and out-of-range timestamps', () => {
    for (const override of [{ s: 'ETHUSDT' }, { i: '4h' }, { h: '1' }, { t: 4133980800_000 }]) {
      const { sockets, events, stop } = setup(); sockets[0].message(60, override);
      expect(events.at(-1)).toMatchObject({ status: 'reconnecting', error: 'INVALID_RESPONSE' });
      expect(events.some(event => event.type === 'candle')).toBe(false); stop();
    }
  });
  it('caps unsuccessful retries and cancels pending retries on unsubscribe', () => {
    const { sockets, events, stop } = setup();
    for (let attempt = 0; attempt < 8; attempt++) { sockets.at(-1)!.onerror?.(); vi.advanceTimersByTime(Math.min(1000 * 2 ** attempt, 30_000)); }
    sockets.at(-1)!.onerror?.();
    expect(events.at(-1)).toEqual({ type: 'status', status: 'error', error: 'NETWORK_ERROR' });
    vi.advanceTimersByTime(300_000); expect(sockets).toHaveLength(9); stop();
    const second = setup(); second.sockets[0].onerror?.(); second.stop(); vi.advanceTimersByTime(300_000); expect(second.sockets).toHaveLength(1);
  });
  it('ignores late messages from replaced sockets', () => {
    const { sockets, events, stop } = setup();
    const oldHandler = sockets[0].onmessage;
    sockets[0].onerror?.(); vi.advanceTimersByTime(1000);
    oldHandler?.({ data: '{}' });
    expect(events.at(-1)).toEqual({ type: 'status', status: 'reconnecting' });
    sockets[1].message(120); expect(events.at(-1)?.type).toBe('candle'); stop();
  });
});

describe('Forex REST provider and unsupported streaming', () => {
  it('lists local reference symbols without a key or any network calls', async () => {
    const key = vi.fn(() => null), provider = new ForexProvider(key);
    expect((await provider.listSymbols()).map(value => value.symbol)).toContain('EURUSD');
    expect(key).not.toHaveBeenCalled();
  });
  it('requires a key for REST and distinguishes unavailable streaming without returning secrets', async () => {
    const network = fetcher().mockResolvedValue(response({ values: [] }));
    const missing = new ForexProvider(() => null, { fetch: network });
    await expect(missing.getHistoricalCandles('EURUSD', 'H1', 0, 3600)).rejects.toThrow('API_KEY_REQUIRED');
    expect(() => missing.subscribeCandles('EURUSD', 'H1', () => {})).toThrow('API_KEY_REQUIRED');
    expect(network).not.toHaveBeenCalled();
    const configured = new ForexProvider(() => 'private-key', { fetch: network });
    await expect(configured.getHistoricalCandles('EURUSD', 'H1', 0, 3600)).resolves.toEqual([]);
    expect(network).toHaveBeenCalledTimes(1);
    expect(() => configured.subscribeCandles('EURUSD', 'H1', () => {})).toThrow('FOREX_NOT_IMPLEMENTED');
  });
  it('preserves encryption-unavailable state instead of turning it into a missing-key error', async () => {
    const provider = new ForexProvider(() => { throw new Error('ENCRYPTION_UNAVAILABLE'); });
    await expect(provider.getHistoricalCandles('EURUSD', 'H1', 0, 3600)).rejects.toThrow('ENCRYPTION_UNAVAILABLE');
  });
});
