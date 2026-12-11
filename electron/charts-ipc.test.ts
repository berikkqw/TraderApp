import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from './db.js';
import { registerChartsIpc } from './ipc/charts.js';
import type { CredentialCipher } from './broker-security.js';
import type { MarketDataProvider } from './market-data/provider.js';
import type { MarketDataEvent } from '../shared/charts.js';

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (event: IpcMainInvokeEvent, request?: unknown) => unknown>() }));
vi.mock('electron', () => ({ ipcMain: { handle: (channel: string, handler: (event: IpcMainInvokeEvent, request?: unknown) => unknown) => handlers.set(channel, handler) } }));
const sender = {} as IpcMainInvokeEvent;
const invoke = (channel: string, request?: unknown) => handlers.get(channel)!(sender, request) as Promise<any>;
const selection = { provider: 'binance', symbol: 'BTCUSDT', timeframe: 'M1' };
let db: Database.Database;
let provider: MarketDataProvider;
let callbacks: ((event: MarketDataEvent) => void)[];
let stops: ReturnType<typeof vi.fn>[];
let send: ReturnType<typeof vi.fn>;
let service: ReturnType<typeof registerChartsIpc>;
const cipher: CredentialCipher = { available: () => true, encrypt: value => Buffer.from(`sealed-${value}`), decrypt: value => value.toString().slice(7) };
beforeEach(() => {
  db = openDatabase(':memory:'); callbacks = []; stops = []; handlers.clear(); send = vi.fn();
  provider = { listSymbols: vi.fn(async () => []), getHistoricalCandles: vi.fn(async () => []), subscribeCandles: vi.fn((_symbol, _timeframe, callback) => { const stop = vi.fn(); callbacks.push(callback); stops.push(stop); return stop; }) };
  service = registerChartsIpc(db, event => event === sender, cipher, send, { binance: provider });
});
afterEach(() => { service.dispose(); db.close(); vi.unstubAllGlobals(); });

describe('chart IPC security and lifecycle', () => {
  it('rejects untrusted senders before network, encryption or database work', () => {
    for (const handler of handlers.values()) expect(() => handler({} as IpcMainInvokeEvent)).toThrow('Untrusted IPC sender');
    expect(provider.listSymbols).not.toHaveBeenCalled(); expect(provider.subscribeCandles).not.toHaveBeenCalled();
  });
  it('validates exact request fields and never accepts provider URLs, renderer paths or oversized ranges', async () => {
    for (const [channel, request] of [
      ['chart:context', {}], ['chart:symbols', { provider: 'binance', url: 'https://evil' }],
      ['chart:history', { ...selection, from: 0, to: 60, url: 'https://evil' }],
      ['chart:history', { ...selection, from: 0, to: 300001 }], ['chart:history', { ...selection, provider: '__proto__', from: 0, to: 60 }],
      ['chart:subscribe', { ...selection, subscriptionId: '../file' }], ['chart:unsubscribe', { subscriptionId: 'x', all: true }],
      ['chart:settings-set', { apiKey: 'test', key: 'language' }],
    ]) expect(await invoke(channel as string, request)).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    expect(provider.listSymbols).not.toHaveBeenCalled(); expect(provider.getHistoricalCandles).not.toHaveBeenCalled(); expect(provider.subscribeCandles).not.toHaveBeenCalled();
  });
  it('returns sanitized context with configured key status but never key contents', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ values: [] }))));
    // Recreate the service so its provider captures the test transport.
    service.dispose();
    service = registerChartsIpc(db, event => event === sender, cipher, send, { binance: provider });
    expect(await invoke('chart:settings-set', { apiKey: 'private-key' })).toEqual({ ok: true, value: { forexApiKeyConfigured: true, forexStub: true } });
    const context = await invoke('chart:context');
    expect(context.value.settings.forexApiKeyConfigured).toBe(true); expect(JSON.stringify(context)).not.toContain('private-key');
    expect(await invoke('chart:history', { ...selection, provider: 'forex', symbol: 'EURUSD', from: 0, to: 60 })).toEqual({ ok: true, value: [] });
    await invoke('chart:settings-set', { apiKey: null });
    expect(await invoke('chart:subscribe', { ...selection, provider: 'forex', symbol: 'EURUSD', subscriptionId: 'forex' })).toEqual({ ok: false, error: 'API_KEY_REQUIRED' });
  });
  it('limits active subscriptions and rejects collisions without replacing someone else', async () => {
    for (let n = 0; n < 32; n++) expect(await invoke('chart:subscribe', { ...selection, subscriptionId: `pane-${n}` })).toMatchObject({ ok: true });
    expect(await invoke('chart:subscribe', { ...selection, subscriptionId: 'pane-0' })).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    expect(await invoke('chart:subscribe', { ...selection, subscriptionId: 'extra' })).toEqual({ ok: false, error: 'SUBSCRIPTION_LIMIT' });
    expect(provider.subscribeCandles).toHaveBeenCalledTimes(32);
    await invoke('chart:unsubscribe', { subscriptionId: 'pane-0' });
    expect(stops[0]).toHaveBeenCalledTimes(1);
    expect(await invoke('chart:subscribe', { ...selection, subscriptionId: 'extra' })).toMatchObject({ ok: true });
  });
  it('routes events by subscription ID and ignores stale callbacks after unsubscribe/reuse/reload', async () => {
    const event: MarketDataEvent = { type: 'status', status: 'live' };
    await invoke('chart:subscribe', { ...selection, subscriptionId: 'pane' }); callbacks[0](event);
    expect(send).toHaveBeenCalledWith({ subscriptionId: 'pane', event });
    await invoke('chart:unsubscribe', { subscriptionId: 'pane' }); send.mockClear(); callbacks[0](event); expect(send).not.toHaveBeenCalled();
    await invoke('chart:subscribe', { ...selection, subscriptionId: 'pane' }); callbacks[0](event); expect(send).not.toHaveBeenCalled();
    callbacks[1](event); expect(send).toHaveBeenCalledTimes(1);
    service.clearSubscriptions(); send.mockClear(); callbacks[1](event); expect(send).not.toHaveBeenCalled();
    expect(stops[1]).toHaveBeenCalledTimes(1);
    expect(await invoke('chart:subscribe', { ...selection, subscriptionId: 'new-page' })).toMatchObject({ ok: true });
  });
  it('cleans up if sending an initial synchronous event fails', async () => {
    const close = vi.fn(); send.mockImplementation(() => { throw new Error('renderer gone'); });
    vi.mocked(provider.subscribeCandles).mockImplementation((_symbol, _timeframe, callback) => { callback({ type: 'status', status: 'connecting' }); return close; });
    await invoke('chart:subscribe', { ...selection, subscriptionId: 'pane' });
    expect(close).toHaveBeenCalledTimes(1);
    expect(await invoke('chart:subscribe', { ...selection, subscriptionId: 'pane' })).toMatchObject({ ok: true });
  });
  it('coalesces concurrent REST requests and releases failures for retry', async () => {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    vi.mocked(provider.getHistoricalCandles).mockImplementation(async () => { await held; throw new Error('private server detail'); });
    const pending = Array.from({ length: 24 }, () => invoke('chart:history', { ...selection, from: 0, to: 60 }));
    await Promise.resolve();
    expect(provider.getHistoricalCandles).toHaveBeenCalledTimes(1);
    release(); expect(await Promise.all(pending)).toEqual(Array.from({ length: 24 }, () => ({ ok: false, error: 'CHART_FAILED' })));
    vi.mocked(provider.getHistoricalCandles).mockResolvedValue([]);
    expect(await invoke('chart:history', { ...selection, from: 0, to: 60 })).toEqual({ ok: true, value: [] });
  });
  it('queues distinct histories without falsely reporting a provider limit', async () => {
    let active = 0, peak = 0;
    vi.mocked(provider.getHistoricalCandles).mockImplementation(async () => {
      active++; peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 1)); active--; return [];
    });
    const results = await Promise.all(Array.from({ length: 24 }, (_, n) => invoke('chart:history', { ...selection, from: n, to: n + 60 })));
    expect(results.every(result => result.ok)).toBe(true);
    expect(provider.getHistoricalCandles).toHaveBeenCalledTimes(24);
    expect(peak).toBe(8);
  });
  it('cancels queued histories on disposal', async () => {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    vi.mocked(provider.getHistoricalCandles).mockImplementation(async () => { await held; return []; });
    const requests = Array.from({ length: 24 }, (_, n) => invoke('chart:history', { ...selection, from: n, to: n + 60 }));
    await Promise.resolve(); service.dispose(); release();
    const results = await Promise.all(requests);
    expect(provider.getHistoricalCandles).toHaveBeenCalledTimes(8);
    expect(results.slice(8).every(result => !result.ok && result.error === 'CHART_FAILED')).toBe(true);
  });
  it('disposes all sockets, ignores late events and rejects new network requests', async () => {
    await invoke('chart:subscribe', { ...selection, subscriptionId: 'pane' }); service.dispose();
    expect(stops[0]).toHaveBeenCalledTimes(1); callbacks[0]({ type: 'status', status: 'live' }); expect(send).not.toHaveBeenCalled();
    expect(await invoke('chart:subscribe', { ...selection, subscriptionId: 'pane' })).toEqual({ ok: false, error: 'CHART_FAILED' });
    expect(await invoke('chart:symbols', { provider: 'binance' })).toEqual({ ok: false, error: 'CHART_FAILED' });
  });
});

