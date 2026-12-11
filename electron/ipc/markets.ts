import type { IpcMainInvokeEvent } from 'electron';
import type { MarketError, MarketResult } from '../../shared/markets.js';
import type { MarketOverview } from '../market-overview.js';
import { handleIpc } from './handle.js';
async function result<T>(operation: () => Promise<T>): Promise<MarketResult<T>> {
  try { return { ok: true, value: await operation() }; }
  catch (error) { const message = error instanceof Error ? error.message : ''; return { ok: false, error: (['NETWORK_ERROR','RATE_LIMITED','INVALID_RESPONSE','INVALID_REQUEST','UNAVAILABLE'].includes(message) ? message : 'UNAVAILABLE') as MarketError }; }
}
export function registerMarketsIpc(service: MarketOverview, trusted: (event: IpcMainInvokeEvent) => boolean): void {
  handleIpc('markets:snapshot', trusted, request => result(() => service.snapshot(request)));
  handleIpc('markets:history', trusted, request => result(() => service.history(request)));
}
