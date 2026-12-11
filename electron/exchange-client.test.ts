import { describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { addDecimal, mapBinanceExecution, mapBybitExecution, ReadOnlyExchangeClient } from './exchange-client.js';
import type { ExchangeConnectRequest } from '../shared/exchanges.js';

const now = Date.parse('2026-10-14T12:00:00Z');
const day = 86_400_000;
const input: ExchangeConnectRequest = { provider: 'binance', region: 'global', apiKey: 'private-api-key', apiSecret: 'private-api-secret', name: 'My exchange', categories: ['spot'], symbols: ['BTCUSDT'], historyDays: 1 };
const permissions = { enableReading: true, enableWithdrawals: false, enableSpotAndMarginTrading: false, enableInternalTransfer: false, enableFutures: false };
const wallet = { uid: 42, balances: [{ asset: 'BTC', free: '0.123456789123456789', locked: '0.000000000000000001' }] };
const fill = { id: '9007199254740993', orderId: '9007199254740994', symbol: 'BTCUSDT', isBuyer: true, price: '63000.12345678', qty: '0.00000001', quoteQty: '0.0006300012345678', commission: '0.0000000001', commissionAsset: 'BTC', time: now - 1000 };
const bybitInput: ExchangeConnectRequest = { ...input, provider: 'bybit', region: 'kazakhstan', categories: ['spot', 'linear'], symbols: [] };
const bybitWallet = { list: [{ accountType: 'UNIFIED', totalEquity: '234.123456', totalWalletBalance: '200.123456', coin: [{ coin: 'USDT', walletBalance: '200.123456', equity: '234.123456', locked: '0', usdValue: '234.123456', borrowAmount: '10.123456' }] }] };
const bybitFill = { execId: 'b-1', orderId: 'o-1', symbol: 'BTCUSDT', side: 'Buy', execPrice: '63000', execQty: '0.0001', execValue: '6.3', execFee: '0.001', feeCurrency: 'USDT', execTime: String(now - 500), execType: 'Trade' };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const bybit = (result: unknown) => response({ retCode: 0, result });
function binanceFetcher(history: (url: URL) => unknown = () => []) {
  return vi.fn<typeof fetch>().mockImplementation(async target => {
    const url = new URL(String(target));
    if (url.pathname.endsWith('apiRestrictions')) return response(permissions);
    if (url.pathname.endsWith('/account')) return response(wallet);
    return response(history(url));
  });
}
describe('read-only exchange REST clients', () => {
  it('sums tiny balances without floating-point rounding', () => {
    expect(addDecimal('0.123456789123456789', '0.000000000000000001')).toBe('0.123456789123456790');
    expect(addDecimal('999999999999999999999.99', '0.01')).toBe('1000000000000000000000.00');
    expect(addDecimal('-1.2', '0.001')).toBe('-1.199');
  });
  it('keeps fill identifiers, fees and exact quantities without fabricating profit', () => {
    expect(mapBinanceExecution(fill)).toEqual({ externalId: fill.id, orderId: fill.orderId, symbol: 'BTCUSDT', category: 'spot', side: 'buy', price: fill.price, quantity: fill.qty, value: fill.quoteQty, fee: fill.commission, feeAsset: 'BTC', occurredAt: new Date(fill.time).toISOString() });
    expect(mapBybitExecution({ ...bybitFill, feeCurrency: '' }, 'linear')).toMatchObject({ feeAsset: null, category: 'linear' });
    expect(() => mapBinanceExecution({ ...fill, id: Number(fill.id) })).toThrow('EXCHANGE_INVALID_DATA');
    expect(() => mapBinanceExecution({ ...fill, qty: 0.1 })).toThrow('EXCHANGE_INVALID_DATA');
    expect(() => mapBybitExecution({ ...bybitFill, side: 'bad' }, 'spot')).toThrow('EXCHANGE_INVALID_DATA');
  });
  it('signs Binance GET requests, rejects redirects and sends no secret in URLs or headers', async () => {
    const fetcher = binanceFetcher(), client = new ReadOnlyExchangeClient(fetcher, () => now);
    const test = await client.test(input);
    expect(test).toMatchObject({ readOnly: true, totalEquityUsd: null, balances: [{ walletBalance: '0.123456789123456790' }] });
    for (const [target, options] of fetcher.mock.calls) {
      const url = new URL(String(target)), signature = url.searchParams.get('signature'); url.searchParams.delete('signature');
      expect(signature).toBe(createHmac('sha256', input.apiSecret).update(url.searchParams.toString()).digest('hex'));
      expect(options).toMatchObject({ method: 'GET', redirect: 'error', headers: { 'X-MBX-APIKEY': input.apiKey } });
      expect(String(target)).not.toContain(input.apiKey); expect(JSON.stringify([target, options])).not.toContain(input.apiSecret);
    }
  });
  it.each(['enableWithdrawals', 'enableInternalTransfer', 'enableMargin', 'enableFutures', 'permitsUniversalTransfer', 'enableVanillaOptions', 'enableFixApiTrade', 'enableSpotAndMarginTrading', 'enablePortfolioMarginTrading'])('rejects the Binance %s permission before fetching account data', async permission => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({ ...permissions, [permission]: true }));
    await expect(new ReadOnlyExchangeClient(fetcher).test(input)).rejects.toThrow('EXCHANGE_READ_ONLY_REQUIRED');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('requires positive permission verification and never returns remote API key fields', async () => {
    await expect(new ReadOnlyExchangeClient(vi.fn<typeof fetch>().mockResolvedValue(response({}))).test(input)).rejects.toThrow('EXCHANGE_READ_ONLY_REQUIRED');
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(bybit({ readOnly: 1, apiKey: input.apiKey, userID: 5 })).mockResolvedValueOnce(bybit(bybitWallet));
    expect(JSON.stringify(await new ReadOnlyExchangeClient(fetcher).test(bybitInput))).not.toContain(input.apiKey);
  });
  it('fails closed on malformed permission flags', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({ ...permissions, enableFutures: 'true' }));
    await expect(new ReadOnlyExchangeClient(fetcher).test(input)).rejects.toThrow('EXCHANGE_READ_ONLY_REQUIRED');
  });
  it.each([0, undefined, '1'])('rejects Bybit readOnly=%s', async readOnly => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(bybit({ readOnly, userID: 5 }));
    await expect(new ReadOnlyExchangeClient(fetcher).test(bybitInput)).rejects.toThrow('EXCHANGE_READ_ONLY_REQUIRED');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('fetches Bybit Kazakhstan unified balances and signs the documented headers', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(bybit({ readOnly: 1, userID: 5 })).mockResolvedValueOnce(bybit(bybitWallet));
    const test = await new ReadOnlyExchangeClient(fetcher, () => now).test(bybitInput);
    expect(test).toMatchObject({ totalEquityUsd: '234.123456', balances: [{ walletBalance: '200.123456', available: null, borrowed: '10.123456' }] });
    const [target, options] = fetcher.mock.calls[1], url = new URL(String(target));
    expect(url.origin).toBe('https://api.bybit.kz');
    expect(options).toMatchObject({ method: 'GET', redirect: 'error', headers: { 'X-BAPI-API-KEY': input.apiKey, 'X-BAPI-TIMESTAMP': String(now), 'X-BAPI-RECV-WINDOW': '10000', 'X-BAPI-SIGN': createHmac('sha256', input.apiSecret).update(String(now) + input.apiKey + '10000' + url.searchParams.toString()).digest('hex') } });
  });
  it('paginates Bybit execution categories and deduplicates repeated fill IDs per category/symbol', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async target => {
      const url = new URL(String(target));
      if (url.pathname.endsWith('query-api')) return bybit({ readOnly: 1, userID: 5 });
      if (url.pathname.endsWith('wallet-balance')) return bybit(bybitWallet);
      if (url.pathname.endsWith('position/list')) return bybit({ category: url.searchParams.get('category'), list: [], nextPageCursor: '' });
      return bybit({ category: url.searchParams.get('category'), list: [bybitFill], nextPageCursor: url.searchParams.has('cursor') ? '' : 'next' });
    });
    const result = await new ReadOnlyExchangeClient(fetcher, () => now).snapshot(bybitInput, now - day + 1, now);
    expect(result.executions).toHaveLength(2);
    expect(result.executions.map(item => item.category)).toEqual(['spot', 'linear']);
    expect(result.warnings).toEqual(['HISTORY_WINDOW_LIMITED', 'EXECUTIONS_NOT_PNL', 'BYBIT_UNIFIED_ONLY']);
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes('cursor=next'))).toHaveLength(2);
  });
  it('rejects repeated Bybit pagination cursors rather than hanging or hiding a gap', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(bybit({ readOnly: 1, userID: 5 })).mockResolvedValueOnce(bybit(bybitWallet)).mockImplementation(async () => bybit({ list: [bybitFill], nextPageCursor: 'same' }));
    await expect(new ReadOnlyExchangeClient(fetcher).snapshot(bybitInput, now - day, now)).rejects.toThrow('EXCHANGE_INVALID_DATA');
  });
  it('reads both linear settlement wallets and inverse positions, preserving hedge sides and decimal P&L', async () => {
    const open = { symbol: 'BTCUSDT', side: 'Buy', size: '0.000000001', avgPrice: '63000.123456789', markPrice: '64000.1', unrealisedPnl: '0.0000009', positionIdx: 1, stopLoss: '60000', takeProfit: '70000' };
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async target => {
      const url = new URL(String(target)), category = url.searchParams.get('category');
      if (url.pathname.endsWith('query-api')) return bybit({ readOnly: 1, userID: 5 });
      if (url.pathname.endsWith('wallet-balance')) return bybit(bybitWallet);
      if (url.pathname.endsWith('position/list')) {
        if (url.searchParams.get('settleCoin') === 'USDC') return bybit({ category, list: [] });
        if (category === 'inverse') return bybit({ category, list: [{ ...open, symbol: 'BTCUSD', positionIdx: 0 }] });
        return bybit({ category, list: url.searchParams.has('cursor') ? [{ ...open, side: 'Sell', positionIdx: 2, unrealisedPnl: '-0.0000009' }] : [open, { size: '0', side: '', avgPrice: '' }], nextPageCursor: url.searchParams.has('cursor') ? '' : 'more' });
      }
      return bybit({ category, list: [] });
    });
    const result = await new ReadOnlyExchangeClient(fetcher, () => now).snapshot({ ...bybitInput, categories: ['linear', 'inverse'], symbols: ['ETHUSDT'] }, now - day + 1, now);
    expect(result.positions).toHaveLength(3);
    expect(result.positions?.[0]).toMatchObject({ quantity: open.size, entryPrice: open.avgPrice, pnlAsset: 'USDT', positionIndex: 1 });
    expect(result.positions?.[1]).toMatchObject({ side: 'sell', unrealizedPnl: '-0.0000009', positionIndex: 2 });
    expect(result.positions?.[2]).toMatchObject({ category: 'inverse', pnlAsset: null, symbol: 'BTCUSD' });
    const calls = fetcher.mock.calls.filter(([url]) => String(url).includes('/position/list'));
    expect(calls).toHaveLength(4);
    expect(calls.every(([url, options]) => !new URL(String(url)).searchParams.has('symbol') && options?.method === 'GET')).toBe(true);
  });
  it.each([
    { side: 'unknown' }, { size: '-1' }, { size: 1 }, { avgPrice: 'NaN' }, { markPrice: '0' }, { positionIdx: 3 },
  ])('rejects malformed nonzero positions before committing a snapshot: %j', async change => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(bybit({ readOnly: 1, userID: 5 })).mockResolvedValueOnce(bybit(bybitWallet)).mockResolvedValue(bybit({ category: 'linear', list: [{ symbol: 'BTCUSDT', side: 'Buy', size: '1', avgPrice: '63000', markPrice: '64000', unrealisedPnl: '1', positionIdx: 0, ...change }] }));
    await expect(new ReadOnlyExchangeClient(fetcher).snapshot(bybitInput, now - day, now)).rejects.toThrow('EXCHANGE_INVALID_DATA');
  });
  it('does not pretend that Spot assets are open derivatives positions', async () => {
    const result = await new ReadOnlyExchangeClient(binanceFetcher()).snapshot(input, now - day, now);
    expect(result.positions).toBeNull();
  });
  it('rejects a repeated position cursor without committing an incomplete position list', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(bybit({ readOnly: 1, userID: 5 })).mockResolvedValueOnce(bybit(bybitWallet)).mockResolvedValue(bybit({ category: 'linear', list: [], nextPageCursor: 'same' }));
    await expect(new ReadOnlyExchangeClient(fetcher).snapshot(bybitInput, now - day, now)).rejects.toThrow('EXCHANGE_INVALID_DATA');
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
  it('splits full Binance time windows and preserves fills sharing IDs across symbols', async () => {
    const data = Array.from({ length: 1000 }, (_, i) => ({ ...fill, id: String(i), time: now - 500 + i % 400 }));
    const fetcher = binanceFetcher(url => Number(url.searchParams.get('endTime')) - Number(url.searchParams.get('startTime')) > day / 2 ? data : [{ ...fill, symbol: url.searchParams.get('symbol') }]);
    const result = await new ReadOnlyExchangeClient(fetcher, () => now).snapshot(input, now - day + 1, now);
    expect(result.executions).toHaveLength(1001);
    expect(fetcher.mock.calls).toHaveLength(5);
    expect(result.warnings).not.toContain('HISTORY_TRUNCATED');
    for (const [target] of fetcher.mock.calls.slice(2)) {
      const url = new URL(String(target));
      expect(Number(url.searchParams.get('endTime')) - Number(url.searchParams.get('startTime'))).toBeLessThan(day);
      expect(url.searchParams.has('fromId')).toBe(false);
    }
  });
  it('caps history requests and explicitly marks an incomplete window', async () => {
    const fetcher = binanceFetcher();
    const result = await new ReadOnlyExchangeClient(fetcher, () => now).snapshot({ ...input, symbols: ['BTCUSDT', 'ETHUSDT'] }, now - 90 * day + 1, now);
    expect(fetcher).toHaveBeenCalledTimes(122);
    expect(result.warnings).toContain('HISTORY_TRUNCATED');
  });
  it('preserves a large numeric JSON ticket before Number can corrupt it', async () => {
    const fetcher = binanceFetcher();
    fetcher.mockResolvedValueOnce(response(permissions)).mockResolvedValueOnce(response(wallet)).mockResolvedValueOnce(new Response(JSON.stringify([fill]).replace('"9007199254740993"', '9007199254740993')));
    const result = await new ReadOnlyExchangeClient(fetcher).snapshot(input, now - day, now);
    expect(result.executions[0].externalId).toBe('9007199254740993');
  });
  it.each([[401,'EXCHANGE_AUTH'], [403,'EXCHANGE_REGION'], [451,'EXCHANGE_REGION'], [429,'EXCHANGE_RATE_LIMIT'], [418,'EXCHANGE_RATE_LIMIT'], [503,'EXCHANGE_NETWORK']] as const)('sanitizes HTTP %i without leaking a response body', async (status, error) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({ message: input.apiSecret }, status));
    await expect(new ReadOnlyExchangeClient(fetcher).test(input)).rejects.toThrow(error);
  });
  it.each([[-1021,'EXCHANGE_CLOCK'], [-2015,'EXCHANGE_AUTH'], [-1003,'EXCHANGE_RATE_LIMIT']] as const)('sanitizes Binance API code %i', async (code, error) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({ code, msg: input.apiSecret }, 400));
    await expect(new ReadOnlyExchangeClient(fetcher).test(input)).rejects.toThrow(error);
  });
  it.each([[10002,'EXCHANGE_CLOCK'], [10005,'EXCHANGE_AUTH'], [10006,'EXCHANGE_RATE_LIMIT']] as const)('sanitizes Bybit API code %i', async (retCode, error) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({ retCode, retMsg: input.apiSecret }));
    await expect(new ReadOnlyExchangeClient(fetcher).test(bybitInput)).rejects.toThrow(error);
  });
  it('sanitizes transport failures and rejects malformed response payloads', async () => {
    await expect(new ReadOnlyExchangeClient(vi.fn<typeof fetch>().mockRejectedValue(new Error(input.apiSecret))).test(input)).rejects.toThrow('EXCHANGE_NETWORK');
    await expect(new ReadOnlyExchangeClient(vi.fn<typeof fetch>().mockResolvedValue(new Response('<html>'))).test(input)).rejects.toThrow('EXCHANGE_INVALID_DATA');
  });
  it('stops consuming oversized streamed responses and cancels the reader', async () => {
    let emitted = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ pull(controller) { emitted += 1; controller.enqueue(new Uint8Array(1_000_000)); }, cancel });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(body));
    await expect(new ReadOnlyExchangeClient(fetcher).test(input)).rejects.toThrow('EXCHANGE_INVALID_DATA');
    expect(cancel).toHaveBeenCalledOnce(); expect(emitted).toBeLessThanOrEqual(7);
  });
  it('aborts credential-bearing network requests when the application stops', async () => {
    let started!: () => void;
    const ready = new Promise<void>(resolve => { started = resolve; });
    const fetcher = vi.fn<typeof fetch>().mockImplementation((_url, options) => new Promise<Response>((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('request aborted')), { once: true }); started();
    }));
    const client = new ReadOnlyExchangeClient(fetcher), pending = client.test(input);
    await ready; client.close();
    await expect(pending).rejects.toThrow('EXCHANGE_NETWORK');
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});
