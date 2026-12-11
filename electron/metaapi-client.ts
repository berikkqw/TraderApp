import type { BridgeContract, BrokerCredentials, Mt5AccountInfo, Mt5Deal, Mt5Position } from '../shared/mt5.js';
import type { Mt5Client } from './mt5-client.js';

const invalid = (): never => { throw new Error('METAAPI_INVALID_DATA'); };
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}
function str(value: unknown): string { if (typeof value !== 'string' || value.length > 4096) return invalid(); return value; }
function num(value: unknown): number { if (typeof value !== 'number' || !Number.isFinite(value)) return invalid(); return value; }
function id(value: unknown): string {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return invalid();
  const result = String(value);
  if (!/^\d{1,20}$/.test(result)) return invalid();
  return result;
}
function time(value: unknown): number {
  const text = str(value);
  if (!/Z$|[+-]\d{2}:\d{2}$/.test(text)) return invalid();
  const result = Date.parse(text);
  if (!Number.isSafeInteger(result) || result < 0 || result > Date.now() + 60000) return invalid();
  return result;
}
function rows(value: unknown): unknown[] { if (!Array.isArray(value)) return invalid(); return value; }
const dealTypes = ['BUY','SELL','BALANCE','CREDIT','CHARGE','CORRECTION','BONUS','COMMISSION','COMMISSION_DAILY','COMMISSION_MONTHLY','COMMISSION_AGENT_DAILY','COMMISSION_AGENT_MONTHLY','INTEREST','BUY_CANCELED','SELL_CANCELED','DIVIDEND','DIVIDEND_FRANKED','TAX'];
export function mapCloudDeal(value: unknown): Mt5Deal {
  const r = record(value), timestamp = time(r.time);
  const type = dealTypes.indexOf(str(r.type).replace(/^DEAL_(?:TYPE_)?/, ''));
  if (type < 0 || r.platform !== 'mt5') return invalid();
  const trading = type < 2;
  const entry = ['DEAL_ENTRY_IN','DEAL_ENTRY_OUT','DEAL_ENTRY_INOUT','DEAL_ENTRY_OUT_BY'].indexOf(String(r.entryType));
  if (trading && entry < 0) return invalid();
  return { ticket: id(r.id), order: id(r.orderId ?? '0'), position_id: id(trading ? r.positionId : (r.positionId ?? '0')),
    time: Math.floor(timestamp / 1000), time_msc: timestamp, type, entry: trading ? entry : 0,
    volume: num(trading ? r.volume : (r.volume ?? 0)), price: num(trading ? r.price : (r.price ?? 0)),
    profit: num(r.profit), commission: num(r.commission ?? 0), swap: num(r.swap ?? 0), fee: num(r.fee ?? 0),
    symbol: str(trading ? r.symbol : (r.symbol ?? '')), comment: str(r.comment ?? '') };
}
export function mapCloudPosition(value: unknown): Mt5Position {
  const r = record(value), timestamp = time(r.time);
  const type = ['POSITION_TYPE_BUY','POSITION_TYPE_SELL'].indexOf(String(r.type));
  if (type < 0) return invalid();
  return { ticket: id(r.id), identifier: id(r.identifier ?? r.id), time: Math.floor(timestamp / 1000), time_msc: timestamp, type,
    volume: num(r.volume), price_open: num(r.openPrice), price_current: num(r.currentPrice),
    sl: num(r.stopLoss ?? 0), tp: num(r.takeProfit ?? 0), profit: num(r.unrealizedProfit), swap: num(r.unrealizedSwap), symbol: str(r.symbol) };
}

/** Only documented read endpoints. No provisioning, trading or cloud deletion calls. */
export class MetaApiClient implements Mt5Client {
  private input: BrokerCredentials | null = null;
  private readonly abort = new AbortController();
  constructor(private readonly fetcher: typeof fetch = fetch) {}
  close(): void { this.abort.abort(); this.input = null; }
  private async get(path: string): Promise<unknown> {
    const input = this.input;
    if (!input?.token || !input.cloudAccountId || !input.region) throw new Error('VALIDATION_ERROR');
    // Never accept a host/URL from the renderer. No credential-bearing redirects.
    if (!/^[a-z]+(?:-[a-z]+)*$/.test(input.region) || !/^[a-zA-Z0-9-]+$/.test(input.cloudAccountId)) throw new Error('VALIDATION_ERROR');
    try {
      const response = await this.fetcher(`https://mt-client-api-v1.${input.region}.agiliumtrade.ai/users/current/accounts/${input.cloudAccountId}/${path}`, {
        method: 'GET', headers: { 'auth-token': input.token, Accept: 'application/json' }, redirect: 'error',
        signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(45000)]),
      });
      if (response.status === 401 || response.status === 403) throw new Error('METAAPI_AUTH');
      if (response.status === 429) throw new Error('METAAPI_RATE_LIMIT');
      if ([404,409,503,504].includes(response.status)) throw new Error('METAAPI_NOT_READY');
      if (!response.ok) throw new Error('METAAPI_NETWORK');
      const reader = response.body?.getReader();
      if (!reader) return invalid();
      let size = 0; const chunks: Uint8Array[] = [];
      try {
        while (true) { const next = await reader.read(); if (next.done) break; size += next.value.length;
          if (size > 16 * 1024 * 1024) return invalid(); chunks.push(next.value); }
      } finally { await reader.cancel(); }
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('METAAPI_')) throw error;
      // Do not retain upstream errors: they can contain credential-bearing request objects.
      // eslint-disable-next-line preserve-caught-error
      throw new Error('METAAPI_NETWORK');
    }
  }
  private async info(): Promise<Mt5AccountInfo> {
    const r = record(await this.get('account-information?refreshTerminalState=true'));
    if (r.platform !== 'mt5') return invalid();
    // tradeAllowed=false alone may mean the market/account is disabled, not investor access.
    if (r.investorMode !== true) throw new Error('METAAPI_READ_ONLY_REQUIRED');
    const mode = r.type === 'ACCOUNT_TRADE_MODE_DEMO' ? 0 : r.type === 'ACCOUNT_TRADE_MODE_REAL' ? 2 : -1;
    if (mode < 0) throw new Error('UNSUPPORTED_ACCOUNT_MODE');
    return { login: id(r.login), server: str(r.server), currency: str(r.currency), trade_mode: mode,
      balance: num(r.balance), equity: num(r.equity), trade_allowed: false };
  }
  async request<C extends keyof BridgeContract>(command: C, params: BridgeContract[C]['request']): Promise<BridgeContract[C]['response']> {
    let result: unknown;
    switch (command) {
      case 'connect': this.input = params as BrokerCredentials; result = await this.info(); break;
      case 'account_info': result = await this.info(); break;
      case 'positions': result = rows(await this.get('positions?refreshTerminalState=true')).map(mapCloudPosition); break;
      case 'history_deals': {
        const range = params as BridgeContract['history_deals']['request'];
        const history: Mt5Deal[] = [], seen = new Set<string>();
        for (let offset = 0; ; offset += 1000) {
          const page = rows(await this.get(`history-deals/time/${encodeURIComponent(range.from)}/${encodeURIComponent(range.to)}?offset=${offset}&limit=1000`));
          if (page.length > 1000 || offset + page.length > 250000) throw new Error('METAAPI_INVALID_DATA');
          for (const value of page) { const deal = mapCloudDeal(value); if (seen.has(deal.ticket)) throw new Error('METAAPI_INVALID_DATA'); seen.add(deal.ticket); history.push(deal); }
          if (page.length < 1000) break;
        }
        result = history; break;
      }
      case 'disconnect': this.close(); result = null; break;
      default: throw new Error('VALIDATION_ERROR');
    }
    return result as BridgeContract[C]['response'];
  }
}
