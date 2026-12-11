import { describe, expect, it, vi } from 'vitest';
import { MetaApiClient, mapCloudDeal, mapCloudPosition } from './metaapi-client.js';
import { credentials } from './broker-security.js';
import type { BrokerCredentials } from '../shared/mt5.js';
const input: BrokerCredentials = { provider: 'metaapi', login: '123', server: 'XMGlobal-MT5 5', password: '', terminalPath: '', token: 'secret-token', cloudAccountId: 'cloud-id', region: 'new-york' };
const account = { platform: 'mt5', login: 123, server: input.server, currency: 'USD', type: 'ACCOUNT_TRADE_MODE_DEMO', balance: 1000, equity: 1012, investorMode: true };
const deal = { id: '9007199254740993', platform: 'mt5', type: 'DEAL_TYPE_SELL', entryType: 'DEAL_ENTRY_OUT', positionId: '55', orderId: '56', time: '2026-01-01T00:00:00Z', symbol: 'EURUSD', volume: 0.1, price: 1.2, profit: 20, commission: -1, swap: -2 };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
describe('MetaApi read-only adapter', () => {
  it('validates cloud credentials without requiring local Python fields', () => {
    expect(credentials(input)).toEqual(input);
    expect(() => credentials({ ...input, region: 'evil.com/path' })).toThrow('VALIDATION_ERROR');
    expect(() => credentials({ ...input, cloudAccountId: '../other' })).toThrow('VALIDATION_ERROR');
    expect(() => credentials({ ...input, token: 'secret\r\nheader' })).toThrow('VALIDATION_ERROR');
  });
  it('maps exact tickets, closing side and net fees into the existing ledger contract', () => {
    expect(mapCloudDeal(deal)).toMatchObject({ ticket: deal.id, type: 1, entry: 1, position_id: '55', profit: 20, commission: -1, swap: -2, time_msc: 1767225600000 });
    expect(mapCloudDeal({ id: '2', platform: 'mt5', type: 'DEAL_TYPE_BALANCE', time: deal.time, profit: 100 })).toMatchObject({ type: 2, symbol: '', volume: 0, profit: 100 });
    expect(() => mapCloudDeal({ ...deal, id: Number(deal.id) })).toThrow();
    expect(() => mapCloudDeal({ ...deal, entryType: undefined })).toThrow();
    expect(() => mapCloudDeal({ ...deal, time: '2026-01-01 10:00:00' })).toThrow();
  });
  it('maps open position and absent stops', () => {
    expect(mapCloudPosition({ id: '55', type: 'POSITION_TYPE_BUY', time: deal.time, symbol: 'EURUSD', volume: 0.1, openPrice: 1.1, currentPrice: 1.2, profit: 110, unrealizedProfit: 10, unrealizedSwap: 0 })).toMatchObject({ ticket: '55', identifier: '55', type: 0, sl: 0, tp: 0, swap: 0, profit: 10 });
  });
  it('uses only GET, rejects redirects, keeps token out of URLs and clears on disconnect', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(account));
    const client = new MetaApiClient(fetcher);
    expect(await client.request('connect', input)).toMatchObject({ balance: 1000, equity: 1012, trade_mode: 0, trade_allowed: false });
    const [url, options] = fetcher.mock.calls[0];
    expect(url).not.toContain(input.token);
    expect(options).toMatchObject({ method: 'GET', redirect: 'error', headers: { 'auth-token': input.token } });
    await client.request('disconnect', undefined);
    await expect(client.request('account_info', undefined)).rejects.toThrow('VALIDATION_ERROR');
  });
  it.each([undefined, false])('requires positively confirmed investor mode (%s)', async investorMode => {
    const client = new MetaApiClient(vi.fn<typeof fetch>().mockResolvedValue(response({ ...account, investorMode, tradeAllowed: false })));
    await expect(client.request('connect', input)).rejects.toThrow('METAAPI_READ_ONLY_REQUIRED');
  });
  it.each([[401,'METAAPI_AUTH'],[403,'METAAPI_AUTH'],[404,'METAAPI_NOT_READY'],[429,'METAAPI_RATE_LIMIT'],[503,'METAAPI_NOT_READY'],[500,'METAAPI_NETWORK']] as const)('sanitizes HTTP %s', async (status, code) => {
    const client = new MetaApiClient(vi.fn<typeof fetch>().mockResolvedValue(response({ secret: input.token }, status)));
    await expect(client.request('connect', input)).rejects.toThrow(code);
  });
  it('paginates history until exhausted, preserving ticket identity', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response(account))
      .mockResolvedValueOnce(response(Array.from({ length: 1000 }, (_, i) => ({ ...deal, id: String(i+1) }))))
      .mockResolvedValueOnce(response([{ ...deal, id: '1001' }]));
    const client = new MetaApiClient(fetcher); await client.request('connect', input);
    const result = await client.request('history_deals', { from: deal.time, to: '2026-01-02T00:00:00Z' });
    expect(result).toHaveLength(1001); expect(fetcher.mock.calls[2][0]).toContain('offset=1000&limit=1000');
  });
  it('rejects a repeated page rather than silently importing incomplete history', async () => {
    const page = Array.from({ length: 1000 }, (_, i) => ({ ...deal, id: String(i+1) }));
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response(account)).mockResolvedValueOnce(response(page)).mockResolvedValueOnce(response(page));
    const client = new MetaApiClient(fetcher); await client.request('connect', input);
    await expect(client.request('history_deals', { from: deal.time, to: '2026-01-02T00:00:00Z' })).rejects.toThrow('METAAPI_INVALID_DATA');
  });
});
