import { attachBinanceStops } from '../src/domain/positionProtection.js';
import { createHmac } from 'node:crypto';
import type { ExchangeIncome, ExchangeBalance, ExchangeCategory, ExchangeConnectRequest, ExchangeCredentials, ExchangeExecution, ExchangePosition, ExchangeSnapshot, ExchangeTestResult } from '../shared/exchanges.js';

type Row = Record<string, unknown>;
export interface ExchangeFetchResult extends ExchangeSnapshot { executions: ExchangeExecution[]; accountIdentity: string; }
export interface ExchangeClient {
  test(input: ExchangeCredentials, categories?: ExchangeCategory[]): Promise<ExchangeTestResult>;
  snapshot(input: ExchangeConnectRequest, from: number, to: number): Promise<ExchangeFetchResult>;
  close?(): void;
}
function row(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('EXCHANGE_INVALID_DATA');
  return value as Row;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 10000) throw new Error('EXCHANGE_INVALID_DATA');
  return value;
}
function string(value: unknown, max = 200): string {
  if (typeof value !== 'string' || !value || value.length > max || /[\0\r\n]/.test(value)) throw new Error('EXCHANGE_INVALID_DATA');
  return value;
}
function decimal(value: unknown): string {
  const result = string(value, 100);
  if (!/^-?\d{1,40}(?:\.\d{1,40})?$/.test(result)) throw new Error('EXCHANGE_INVALID_DATA');
  return result;
}
function nullableDecimal(value: unknown): string | null { return value === undefined || value === null || value === '' ? null : decimal(value); }
function id(value: unknown): string {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  return string(value);
}
function timestamp(value: unknown): string {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 946684800000 || number > 4102444800000) throw new Error('EXCHANGE_INVALID_DATA');
  return new Date(number).toISOString();
}
/** Fixed-point addition, never IEEE floating-point accounting. */
export function addDecimal(a: string, b: string): string {
  decimal(a); decimal(b);
  const scale = Math.max(a.split('.')[1]?.length ?? 0, b.split('.')[1]?.length ?? 0);
  const scaled = (value: string) => { const [whole, fraction = ''] = value.replace('-', '').split('.'); return BigInt(whole + fraction.padEnd(scale, '0')) * (value.startsWith('-') ? -1n : 1n); };
  const sum = scaled(a) + scaled(b), digits = (sum < 0n ? -sum : sum).toString().padStart(scale + 1, '0');
  return `${sum < 0n ? '-' : ''}${scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}` : digits}`;
}
export function mapBinanceExecution(value: unknown): ExchangeExecution {
  const item = row(value);
  if (typeof item.isBuyer !== 'boolean') throw new Error('EXCHANGE_INVALID_DATA');
  return { externalId: id(item.id), orderId: id(item.orderId), symbol: string(item.symbol, 40), category: 'spot', side: item.isBuyer ? 'buy' : 'sell', price: decimal(item.price), quantity: decimal(item.qty), value: nullableDecimal(item.quoteQty), fee: decimal(item.commission), feeAsset: string(item.commissionAsset, 40), occurredAt: timestamp(item.time) };
}
export function mapBybitExecution(value: unknown, category: ExchangeCategory): ExchangeExecution {
  const item = row(value);
  if (item.side !== 'Buy' && item.side !== 'Sell') throw new Error('EXCHANGE_INVALID_DATA');
  return { externalId: id(item.execId), orderId: id(item.orderId), symbol: string(item.symbol, 40), category, side: item.side === 'Buy' ? 'buy' : 'sell', price: decimal(item.execPrice), quantity: decimal(item.execQty), value: nullableDecimal(item.execValue), fee: decimal(item.execFee), feeAsset: item.feeCurrency ? string(item.feeCurrency, 40) : null, occurredAt: timestamp(item.execTime) };
}
const binancePaths = new Set(['/sapi/v1/account/apiRestrictions', '/api/v3/account', '/api/v3/myTrades', '/fapi/v3/account', '/fapi/v3/positionRisk', '/fapi/v1/userTrades', '/fapi/v1/income', '/fapi/v1/openOrders', '/fapi/v1/openAlgoOrders']);
const bybitPaths = new Set(['/v5/user/query-api', '/v5/account/wallet-balance', '/v5/execution/list', '/v5/position/list']);
const day = 86_400_000;
const maximumHistoryRequests = 120;

/** Main-process HMAC adapter. Hard allowlists and a fixed GET method make trading unavailable. */
export class ReadOnlyExchangeClient implements ExchangeClient {
  private readonly abort = new AbortController();
  constructor(private readonly fetcher: typeof fetch = fetch, private readonly now: () => number = Date.now) {}
  close(): void { this.abort.abort(); }
  private async get(input: ExchangeCredentials, path: string, values: Record<string, string> = {}): Promise<unknown> {
    const binance = input.provider === 'binance';
    if (!(binance ? binancePaths : bybitPaths).has(path)) throw new Error('VALIDATION_ERROR');
    const host = binance ? (path.startsWith('/fapi/') ? 'https://fapi.binance.com' : 'https://api.binance.com') : input.region === 'kazakhstan' ? 'https://api.bybit.kz' : 'https://api.bybit.com';
    const time = String(this.now()), recvWindow = '10000';
    const query = new URLSearchParams(values);
    const headers: Record<string, string> = {};
    if (binance) {
      query.set('timestamp', time); query.set('recvWindow', recvWindow);
      query.set('signature', createHmac('sha256', input.apiSecret).update(query.toString()).digest('hex'));
      headers['X-MBX-APIKEY'] = input.apiKey;
    } else {
      headers['X-BAPI-API-KEY'] = input.apiKey; headers['X-BAPI-TIMESTAMP'] = time; headers['X-BAPI-RECV-WINDOW'] = recvWindow;
      headers['X-BAPI-SIGN'] = createHmac('sha256', input.apiSecret).update(time + input.apiKey + recvWindow + query.toString()).digest('hex');
    }
    let response: Response;
    try { response = await this.fetcher(`${host}${path}?${query.toString()}`, { method: 'GET', headers, redirect: 'error', signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(15000)]) }); }
    catch { throw new Error('EXCHANGE_NETWORK'); }
    if (response.status === 429 || response.status === 418) throw new Error('EXCHANGE_RATE_LIMIT');
    if (response.status === 451 || response.status === 403) throw new Error('EXCHANGE_REGION');
    if (response.status === 401) throw new Error(binance && path.startsWith('/fapi/') ? 'EXCHANGE_FUTURES_AUTH' : 'EXCHANGE_AUTH');
    if (response.status >= 500) throw new Error('EXCHANGE_NETWORK');
    let body: unknown;
    try {
      const reader = response.body?.getReader();
      if (!reader) throw new Error();
      let size = 0;
      const chunks: Uint8Array[] = [];
      try {
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          size += next.value.length;
          if (size > 5_000_000) throw new Error();
          chunks.push(next.value);
        }
      } finally { await reader.cancel(); }
      const content = Buffer.concat(chunks).toString('utf8');
      // V8 source contexts preserve exchange integer identifiers larger than 2^53.
      body = JSON.parse(content, (_key, value: unknown, context?: { source?: string }) => {
        if (typeof value === 'number' && Number.isInteger(value) && !Number.isSafeInteger(value)) {
          if (context?.source && /^\d+$/.test(context.source)) return context.source;
          throw new Error();
        }
        return value;
      });
    } catch { throw new Error('EXCHANGE_INVALID_DATA'); }
    const code = body && !Array.isArray(body) && typeof body === 'object' ? (body as Row)[binance ? 'code' : 'retCode'] : undefined;
    if (binance && typeof code === 'number' && code < 0) {
      if (code === -1021) throw new Error('EXCHANGE_CLOCK');
      if ([-2014, -2015, -1022].includes(code)) throw new Error(path.startsWith('/fapi/') ? 'EXCHANGE_FUTURES_AUTH' : 'EXCHANGE_AUTH');
      if (code === -1003) throw new Error('EXCHANGE_RATE_LIMIT');
      throw new Error('EXCHANGE_SYNC_FAILED');
    }
    if (!response.ok) throw new Error('EXCHANGE_SYNC_FAILED');
    if (!binance) {
      if (code === 10002) throw new Error('EXCHANGE_CLOCK');
      if ([10003, 10004, 10005, 10007, 10010, 33004].includes(Number(code))) throw new Error('EXCHANGE_AUTH');
      if (code === 10006) throw new Error('EXCHANGE_RATE_LIMIT');
      if (code !== 0) throw new Error('EXCHANGE_SYNC_FAILED');
      return row(body).result;
    }
    return body;
  }
  private async balances(input: ExchangeCredentials): Promise<Pick<ExchangeSnapshot, 'balances' | 'totalEquityUsd' | 'totalWalletBalanceUsd'> & { accountIdentity: string }> {
    if (input.provider === 'binance') {
      const permission = row(await this.get(input, '/sapi/v1/account/apiRestrictions'));
      const forbidden = ['enableWithdrawals', 'enableInternalTransfer', 'enableMargin', 'enableFutures', 'permitsUniversalTransfer', 'enableVanillaOptions', 'enableFixApiTrade', 'enableSpotAndMarginTrading', 'enablePortfolioMarginTrading'];
      if (permission.enableReading !== true || permission.enableWithdrawals !== false || permission.enableSpotAndMarginTrading !== false || forbidden.some(key => permission[key] !== undefined && permission[key] !== false)) throw new Error('EXCHANGE_READ_ONLY_REQUIRED');
      const data = row(await this.get(input, '/api/v3/account', { omitZeroBalances: 'true' }));
      const balances: ExchangeBalance[] = list(data.balances).map(value => {
        const item = row(value), free = decimal(item.free), locked = decimal(item.locked);
        return { asset: string(item.asset, 40), walletBalance: addDecimal(free, locked), available: free, locked, equity: null, usdValue: null, borrowed: null };
      });
      return { balances, totalEquityUsd: null, totalWalletBalanceUsd: null, accountIdentity: id(data.uid) };
    }
    const permission = row(await this.get(input, '/v5/user/query-api'));
    if (permission.readOnly !== 1) throw new Error('EXCHANGE_READ_ONLY_REQUIRED');
    const result = row(await this.get(input, '/v5/account/wallet-balance', { accountType: 'UNIFIED' }));
    const wallet = list(result.list).map(row).find(item => item.accountType === 'UNIFIED');
    if (!wallet) throw new Error('EXCHANGE_INVALID_DATA');
    const balances: ExchangeBalance[] = list(wallet.coin).map(value => {
      const item = row(value);
      return { asset: string(item.coin, 40), walletBalance: decimal(item.walletBalance), available: null, locked: nullableDecimal(item.locked), equity: nullableDecimal(item.equity), usdValue: nullableDecimal(item.usdValue), borrowed: nullableDecimal(item.borrowAmount) };
    });
    const accountIdentity = id(permission.userIDInt64 && permission.userIDInt64 !== '0' ? permission.userIDInt64 : permission.userID);
    return { balances, totalEquityUsd: nullableDecimal(wallet.totalEquity), totalWalletBalanceUsd: nullableDecimal(wallet.totalWalletBalance), accountIdentity };
  }
  async test(input: ExchangeCredentials, categories: ExchangeCategory[] = ['spot']): Promise<ExchangeTestResult> {
    const data = await this.balances(input);
    const futures = input.provider === 'binance' && categories.includes('linear');
    if (futures) await this.futuresState(input);
    return { provider: input.provider, readOnly: true, balances: data.balances, totalEquityUsd: data.totalEquityUsd, ...(futures ? { futuresVerified: true } : {}) };
  }
  private async positions(input: ExchangeConnectRequest): Promise<ExchangePosition[] | null> {
    if (input.provider !== 'bybit' || !input.categories.some(category => category !== 'spot')) return null;
    const positions = new Map<string, ExchangePosition>();
    let requests = 0;
    for (const category of input.categories) {
      if (category === 'spot') continue;
      // Linear requires a symbol or settlement coin; USDT and USDC are queried
      // separately. Position scope intentionally does not inherit the history filter.
      for (const settleCoin of category === 'linear' ? ['USDT', 'USDC'] : ['']) {
        let cursor = ''; const seen = new Set<string>();
        do {
          if (++requests > 100) throw new Error('EXCHANGE_INVALID_DATA');
          const query: Record<string, string> = { category, limit: '200' };
          if (settleCoin) query.settleCoin = settleCoin;
          if (cursor) query.cursor = cursor;
          const data = row(await this.get(input, '/v5/position/list', query));
          if (data.category !== category) throw new Error('EXCHANGE_INVALID_DATA');
          const page = list(data.list);
          if (page.length > 200) throw new Error('EXCHANGE_INVALID_DATA');
          for (const value of page) {
            const item = row(value), quantity = decimal(item.size);
            if (/^0+(?:\.0+)?$/.test(quantity)) continue;
            if (quantity.startsWith('-') || (item.side !== 'Buy' && item.side !== 'Sell') || ![0, 1, 2].includes(Number(item.positionIdx)) || typeof item.positionIdx !== 'number') throw new Error('EXCHANGE_INVALID_DATA');
            const position: ExchangePosition = {
              symbol: string(item.symbol, 40), category, positionIndex: item.positionIdx as 0 | 1 | 2,
              side: item.side === 'Buy' ? 'buy' : 'sell', quantity,
              entryPrice: decimal(item.avgPrice), markPrice: decimal(item.markPrice),
              unrealizedPnl: decimal(item.unrealisedPnl), pnlAsset: settleCoin || null,
              stopLoss: nullableDecimal(item.stopLoss), takeProfit: nullableDecimal(item.takeProfit),
            };
            if ([position.entryPrice, position.markPrice].some(price => price.startsWith('-') || /^0+(?:\.0+)?$/.test(price))) throw new Error('EXCHANGE_INVALID_DATA');
            const key = `${category}:${position.symbol}:${position.positionIndex}`;
            if (positions.has(key) || positions.size >= 10000) throw new Error('EXCHANGE_INVALID_DATA');
            positions.set(key, position);
          }
          cursor = data.nextPageCursor ? string(data.nextPageCursor, 2000) : '';
          if (cursor && seen.has(cursor)) throw new Error('EXCHANGE_INVALID_DATA');
          seen.add(cursor);
        } while (cursor);
      }
    }
    return [...positions.values()];
  }
  private async futuresState(input: ExchangeCredentials) {
    const account = row(await this.get(input, '/fapi/v3/account'));
    const balances: ExchangeBalance[] = list(account.assets).map(value => {
      const item = row(value);
      return { asset: string(item.asset, 40), walletBalance: decimal(item.walletBalance), available: decimal(item.availableBalance), equity: decimal(item.marginBalance), locked: null, usdValue: null, borrowed: null };
    });
    const positions: ExchangePosition[] = list(await this.get(input, '/fapi/v3/positionRisk')).flatMap(value => {
      const item = row(value), amount = decimal(item.positionAmt);
      if (/^-?0+(?:\.0+)?$/.test(amount)) return [];
      if (!['BOTH', 'LONG', 'SHORT'].includes(String(item.positionSide))) throw new Error('EXCHANGE_INVALID_DATA');
      return [{ symbol: string(item.symbol, 40), category: 'linear', positionIndex: item.positionSide === 'LONG' ? 1 : item.positionSide === 'SHORT' ? 2 : 0,
        side: amount.startsWith('-') ? 'sell' : 'buy', quantity: amount.replace('-', ''), entryPrice: decimal(item.entryPrice), markPrice: decimal(item.markPrice),
        unrealizedPnl: decimal(item.unRealizedProfit), pnlAsset: string(item.marginAsset, 40), stopLoss: null, takeProfit: null }];
    });
    const orders:Record<string,unknown>[]=[];let complete=true;
    if(positions.length){
      for(const endpoint of ['/fapi/v1/openOrders','/fapi/v1/openAlgoOrders']){
        try{orders.push(...list(await this.get(input,endpoint)).map(row));}catch{complete=false;}
      }
    }
    return { balances, positions:attachBinanceStops(positions,orders,complete) };
  }
  private async futures(input: ExchangeConnectRequest, from: number, to: number) {
    const { balances, positions } = await this.futuresState(input);
    const income = new Map<string, ExchangeIncome>();
    let requests = 0, truncated = false;
    for (let page = 1; page <= 30; page++) {
      const rows = list(await this.get(input, '/fapi/v1/income', { startTime: String(from), endTime: String(to), limit: '1000', page: String(page) }));
      if (rows.length > 1000) throw new Error('EXCHANGE_INVALID_DATA');
      for (const value of rows) {
        const item = row(value), record: ExchangeIncome = { externalId: id(item.tranId), type: string(item.incomeType), asset: string(item.asset, 40), amount: decimal(item.income), symbol: item.symbol === '' ? '' : string(item.symbol, 40), occurredAt: timestamp(item.time) };
        if (Date.parse(record.occurredAt) < from || Date.parse(record.occurredAt) > to) throw new Error('EXCHANGE_INVALID_DATA');
        income.set(`${record.type}:${record.externalId}`, record);
      }
      if (rows.length < 1000) break;
      if (page === 30) truncated = true;
    }
    const executions = new Map<string, ExchangeExecution>();
    const symbols = [...new Set([...input.symbols, ...positions.map(p => p.symbol), ...[...income.values()].map(i => i.symbol).filter(Boolean)])];
    const window = async (symbol: string, start: number, end: number): Promise<void> => {
      if (++requests > maximumHistoryRequests) { truncated = true; return; }
      const rows = list(await this.get(input, '/fapi/v1/userTrades', { symbol, startTime: String(start), endTime: String(end), limit: '1000' }));
      if (rows.length > 1000) throw new Error('EXCHANGE_INVALID_DATA');
      for (const value of rows) {
        const item = row(value);
        if (item.symbol !== symbol || !['BUY', 'SELL'].includes(String(item.side))) throw new Error('EXCHANGE_INVALID_DATA');
        const execution: ExchangeExecution = { externalId: id(item.id), orderId: id(item.orderId), symbol, category: 'linear', side: item.side === 'BUY' ? 'buy' : 'sell', price: decimal(item.price), quantity: decimal(item.qty), value: nullableDecimal(item.quoteQty), fee: decimal(item.commission), feeAsset: string(item.commissionAsset, 40), occurredAt: timestamp(item.time), realizedPnl: decimal(item.realizedPnl), ...(['BOTH','LONG','SHORT'].includes(String(item.positionSide))?{positionSide:item.positionSide as 'BOTH'|'LONG'|'SHORT'}:{}) };
        if (Date.parse(execution.occurredAt) >= from && Date.parse(execution.occurredAt) <= to) executions.set(`${symbol}:${execution.externalId}`, execution);
      }
      if (rows.length === 1000) {
        if (start === end) { truncated = true; return; }
        const mid = Math.floor((start + end) / 2);
        await window(symbol, mid + 1, end); await window(symbol, start, mid);
      }
    };
    for (let end = to; end >= from; end -= 7 * day) {
      for (const symbol of symbols) await window(symbol, Math.max(from, end - 7 * day + 1), end);
      if (requests >= maximumHistoryRequests) { truncated = true; break; }
    }
    return { balances, positions, income: [...income.values()].sort((a,b) => b.occurredAt.localeCompare(a.occurredAt)), executions: [...executions.values()], truncated };
  }
  async snapshot(input: ExchangeConnectRequest, from: number, to: number): Promise<ExchangeFetchResult> {
    const balances = await this.balances(input);
    let positions = await this.positions(input);
    const futures = input.provider === 'binance' && input.categories.includes('linear') ? await this.futures(input, from, to) : undefined;
    if (futures) positions = futures.positions;
    const executions = new Map<string, ExchangeExecution>();
    const put = (item: ExchangeExecution) => { if (Date.parse(item.occurredAt) >= from && Date.parse(item.occurredAt) <= to) executions.set(`${item.category}:${item.symbol}:${item.externalId}`, item); };
    let requests = 0, truncated = false;
    if (input.provider === 'binance') {
      // Binance disallows fromId combined with a time window. Split full windows
      // recursively instead, retaining fills sharing a timestamp and flagging a saturated millisecond.
      const window = async (symbol: string, start: number, end: number): Promise<void> => {
        if (requests >= maximumHistoryRequests) { truncated = true; return; }
        requests += 1;
        const page = list(await this.get(input, '/api/v3/myTrades', { symbol, startTime: String(start), endTime: String(end), limit: '1000' }));
        if (page.length > 1000) throw new Error('EXCHANGE_INVALID_DATA');
        for (const value of page) { const item = mapBinanceExecution(value); if (item.symbol !== symbol) throw new Error('EXCHANGE_INVALID_DATA'); put(item); }
        if (page.length === 1000) {
          if (start === end) { truncated = true; return; }
          const middle = Math.floor((start + end) / 2);
          await window(symbol, middle + 1, end); await window(symbol, start, middle);
        }
      };
      // Newest days first, round-robin symbols: a bounded sync never starves recent activity.
      for (let end = to; end >= from && requests < maximumHistoryRequests; end -= day) {
        for (const symbol of input.categories.includes('spot') ? input.symbols : []) await window(symbol, Math.max(from, end - day + 1), end);
        if (requests >= maximumHistoryRequests && end - day >= from) truncated = true;
      }
    } else {
      for (let end = to; end >= from && requests < maximumHistoryRequests; end -= 7 * day) {
        for (const category of input.categories) {
          for (const symbol of input.symbols.length ? input.symbols : ['']) {
            let cursor = '';
            const cursors = new Set<string>();
            do {
              if (requests >= maximumHistoryRequests) { truncated = true; break; }
              requests += 1;
              const query: Record<string, string> = { category, startTime: String(Math.max(from, end - 7 * day + 1)), endTime: String(end), limit: '100', execType: 'Trade' };
              if (symbol) query.symbol = symbol; if (cursor) query.cursor = cursor;
              const data = row(await this.get(input, '/v5/execution/list', query));
              if (data.category !== undefined && data.category !== category) throw new Error('EXCHANGE_INVALID_DATA');
              const page = list(data.list);
              if (page.length > 100) throw new Error('EXCHANGE_INVALID_DATA');
              for (const value of page) {
                const item = mapBybitExecution(value, category);
                if (symbol && item.symbol !== symbol) throw new Error('EXCHANGE_INVALID_DATA');
                put(item);
              }
              cursor = data.nextPageCursor ? string(data.nextPageCursor, 2000) : '';
              if (cursor && cursors.has(cursor)) throw new Error('EXCHANGE_INVALID_DATA');
              cursors.add(cursor);
            } while (cursor);
          }
        }
        if (requests >= maximumHistoryRequests && end - 7 * day >= from) truncated = true;
      }
    }
    if (futures) for (const execution of futures.executions) put(execution);
    return { ...balances, ...(futures ? { futures: { balances: futures.balances, income: futures.income, truncated: futures.truncated } } : {}), positions, executions: [...executions.values()], historyFrom: new Date(from).toISOString(), historyTo: new Date(to).toISOString(), warnings: ['HISTORY_WINDOW_LIMITED', 'EXECUTIONS_NOT_PNL', ...(input.provider === 'binance' ? (futures ? [] : ['BINANCE_SPOT_ONLY' as const]) : ['BYBIT_UNIFIED_ONLY' as const]), ...(input.symbols.length ? ['SYMBOLS_FILTERED' as const] : []), ...(truncated ? ['HISTORY_TRUNCATED' as const] : [])] };
  }
}
