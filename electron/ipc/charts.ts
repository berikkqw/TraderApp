import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import type { ChartError, ChartResult, ChartStreamEvent, MarketProviderId } from '../../shared/charts.js';
import type { CredentialCipher } from '../broker-security.js';
import { object, text } from '../broker-security.js';
import { createChartDrawing, deleteChartDrawing, getChartContext, listChartDrawings, listChartOpenTrades, readForexApiKey, setChartSettings, updateChartDrawing } from '../charts.js';
import { BinanceProvider } from '../market-data/binance.js';
import { ForexProvider } from '../market-data/forex.js';
import type { MarketDataProvider } from '../market-data/provider.js';
import { historicalRange, providerId, selection } from '../market-data/validation.js';
import { handleIpc } from './handle.js';

const expected: ChartError[] = ['DAILY_LIMIT_REACHED', 'FOREX_ACCESS_DENIED', 'VALIDATION_ERROR', 'NETWORK_ERROR', 'RATE_LIMITED', 'PROVIDER_UNAVAILABLE', 'INVALID_RESPONSE', 'API_KEY_REQUIRED', 'FOREX_NOT_IMPLEMENTED', 'ENCRYPTION_UNAVAILABLE', 'DRAWING_NOT_FOUND', 'DRAWING_CONFLICT', 'DRAWING_LIMIT', 'SUBSCRIPTION_LIMIT'];
async function result<T>(operation: () => T | Promise<T>): Promise<ChartResult<T>> {
  try { return { ok: true, value: await operation() }; }
  catch (error) {
    const code = error instanceof Error ? error.message : '';
    return { ok: false, error: expected.includes(code as ChartError) ? code as ChartError : 'CHART_FAILED' };
  }
}
export function registerChartsIpc(db: Database.Database, trusted: (event: IpcMainInvokeEvent) => boolean, cipher: CredentialCipher,
  send: (event: ChartStreamEvent) => void, overrides: Partial<Record<MarketProviderId, MarketDataProvider>> = {}): { clearSubscriptions(): void; dispose(): void } {
  const providers: Record<MarketProviderId, MarketDataProvider> = {
    binance: overrides.binance ?? new BinanceProvider(), forex: overrides.forex ?? new ForexProvider(() => readForexApiKey(db, cipher)),
  };
  const subscriptions = new Map<string, { close: () => void }>();
  let disposed = false, pendingRequests = 0;
  const waiting: { start(): void; reject(error: Error): void }[] = [];
  const inFlight = new Map<string, Promise<unknown>>();
  const remote = <T>(operation: () => Promise<T>): Promise<T> => new Promise((resolve, reject) => {
    if (disposed || waiting.length >= 128) { reject(new Error('CHART_FAILED')); return; }
    const start = () => {
      pendingRequests++;
      void Promise.resolve().then(operation).then(resolve, reject).finally(() => {
        pendingRequests--;
        if (!disposed) waiting.shift()?.start();
      });
    };
    if (pendingRequests < 8) start(); else waiting.push({ start, reject });
  });
  const shared = <T>(key: string, operation: () => Promise<T>): Promise<T> => {
    const existing = inFlight.get(key);
    if (existing) return existing as Promise<T>;
    const promise = remote(operation);
    inFlight.set(key, promise);
    void promise.finally(() => { if (inFlight.get(key) === promise) inFlight.delete(key); }).catch(() => undefined);
    return promise;
  };
  const clearSubscriptions = () => {
    const active = [...subscriptions.values()]; subscriptions.clear();
    for (const value of active) value.close();
  };
  handleIpc('chart:context', trusted, request => result(() => getChartContext(db, request)));
  handleIpc('chart:settings-set', trusted, request => result(() => setChartSettings(db, request, cipher)));
  handleIpc('chart:symbols', trusted, request => result(() => {
    const { provider } = object(request, ['provider']);
    return shared(`symbols:${providerId(provider)}`, () => providers[providerId(provider)].listSymbols());
  }));
  handleIpc('chart:history', trusted, request => result(() => {
    const selected = selection(request, ['from', 'to']), row = request as unknown as Record<string, unknown>;
    const range = historicalRange(selected.symbol, selected.timeframe, row.from, row.to, selected.provider);
    return shared(JSON.stringify([selected.provider, range]), () => providers[selected.provider].getHistoricalCandles(range.symbol, range.timeframe, range.from, range.to));
  }));
  handleIpc('chart:subscribe', trusted, request => result(() => {
    if (disposed) throw new Error('CHART_FAILED');
    const selected = selection(request, ['subscriptionId']);
    const id = text((request as unknown as Record<string, unknown>).subscriptionId, 100);
    if (!/^[a-zA-Z0-9-]{1,100}$/.test(id)) throw new Error('VALIDATION_ERROR');
    if (subscriptions.has(id)) throw new Error('VALIDATION_ERROR');
    // Four ordinary cards, four ICT2 four-timeframe monitors, and chart panes.
    if (subscriptions.size >= 32) throw new Error('SUBSCRIPTION_LIMIT');
    const token = { close: () => {} }; subscriptions.set(id, token);
    try {
      token.close = providers[selected.provider].subscribeCandles(selected.symbol, selected.timeframe, event => {
        if (disposed || subscriptions.get(id) !== token) return;
        try { send({ subscriptionId: id, event }); } catch { token.close(); subscriptions.delete(id); }
      });
      if (subscriptions.get(id) !== token) token.close();
    } catch (error) { subscriptions.delete(id); throw error; }
    return { subscriptionId: id };
  }));
  handleIpc('chart:unsubscribe', trusted, request => result(() => {
    const { subscriptionId } = object(request, ['subscriptionId']), id = text(subscriptionId, 100);
    subscriptions.get(id)?.close(); subscriptions.delete(id);
    return { subscriptionId: id };
  }));
  handleIpc('chart:drawings-list', trusted, request => result(() => listChartDrawings(db, request)));
  handleIpc('chart:drawings-create', trusted, request => result(() => createChartDrawing(db, request)));
  handleIpc('chart:drawings-update', trusted, request => result(() => updateChartDrawing(db, request)));
  handleIpc('chart:drawings-delete', trusted, request => result(() => deleteChartDrawing(db, request)));
  handleIpc('chart:open-trades', trusted, request => result(() => listChartOpenTrades(db, request)));
  return { clearSubscriptions, dispose: () => { disposed = true; for (const item of waiting.splice(0)) item.reject(new Error('CHART_FAILED')); inFlight.clear(); clearSubscriptions(); } };
}

