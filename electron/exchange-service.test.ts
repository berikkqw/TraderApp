import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import { openDatabase } from './db.js';
import { exchangeConnectInput, exchangeCredentials, ExchangeService } from './exchange-service.js';
import type { CredentialCipher } from './broker-security.js';
import type { ExchangeClient, ExchangeFetchResult } from './exchange-client.js';
import type { ExchangeConnectRequest } from '../shared/exchanges.js';

const time = Date.parse('2026-10-14T12:00:00Z');
const input: ExchangeConnectRequest = { name: 'Binance', provider: 'binance', region: 'global', apiKey: 'private-api-key', apiSecret: 'private-api-secret', categories: ['spot'], symbols: ['BTCUSDT'], historyDays: 7 };
const snapshot: ExchangeFetchResult = { positions: null, accountIdentity: '42', balances: [{ asset: 'BTC', walletBalance: '0.000000001', available: '0.000000001', locked: '0', equity: null, borrowed: null, usdValue: null }], totalEquityUsd: null, totalWalletBalanceUsd: null, warnings: ['HISTORY_WINDOW_LIMITED', 'BINANCE_SPOT_ONLY', 'EXECUTIONS_NOT_PNL', 'SYMBOLS_FILTERED'], historyFrom: '2026-10-07T12:00:00.001Z', historyTo: new Date(time).toISOString(), executions: [{ externalId: '9007199254740993', orderId: '1', category: 'spot', symbol: 'BTCUSDT', side: 'buy', price: '63000.000000001', quantity: '0.000000001', value: '0.000063', fee: '0.00000000001', feeAsset: 'BTC', occurredAt: new Date(time - 1000).toISOString() }] };
const databases: Database.Database[] = [];
afterEach(() => { databases.splice(0).forEach(db => { if (db.open) db.close(); }); });
function fixture() {
  const db = openDatabase(':memory:'); databases.push(db);
  const key = randomBytes(32), iv = randomBytes(16);
  const cipher: CredentialCipher = { available: () => true, encrypt: value => { const encrypt = createCipheriv('aes-256-cbc', key, iv); return Buffer.concat([encrypt.update(value), encrypt.final()]); }, decrypt: value => { const decrypt = createDecipheriv('aes-256-cbc', key, iv); return Buffer.concat([decrypt.update(value), decrypt.final()]).toString(); } };
  const client: ExchangeClient = { test: vi.fn().mockResolvedValue({ provider: 'binance', readOnly: true, balances: snapshot.balances, totalEquityUsd: null }), snapshot: vi.fn().mockResolvedValue(snapshot) };
  const service = new ExchangeService(db, cipher, client, () => time);
  return { db, cipher, client, service };
}
describe('exchange main-process storage and lifecycle', () => {
  it('adds USD-M using saved credentials while retaining Spot and identity', async () => {
    const { service, client } = fixture();
    const first = await service.connect(input);
    vi.mocked(client.snapshot).mockResolvedValueOnce({ ...snapshot, futures: { balances: [], income: [], truncated: false } });
    const updated = await service.enableFutures({ id: first.connection.id });
    expect(updated.connection.categories).toEqual(['spot', 'linear']);
    expect(updated.connection.id).toBe(first.connection.id);
    expect(client.snapshot).toHaveBeenLastCalledWith(expect.objectContaining({ categories: ['spot', 'linear'], apiKey: input.apiKey }), expect.any(Number), expect.any(Number));
    expect(JSON.stringify(updated)).not.toContain(input.apiKey);
    expect(updated.totalExecutions).toBe(1);
  });
  it('retains the previous Spot snapshot and scope if USD-M access fails', async () => {
    const { service, client } = fixture();
    const first = await service.connect(input);
    vi.mocked(client.snapshot).mockRejectedValueOnce(new Error('EXCHANGE_FUTURES_AUTH'));
    await expect(service.enableFutures({ id: first.connection.id })).rejects.toThrow('EXCHANGE_FUTURES_AUTH');
    expect(service.get({ id: first.connection.id })).toEqual({ ...first, connection: { ...first.connection, futuresError: 'EXCHANGE_FUTURES_AUTH' } });
    // A Spot refresh must not silently erase the failed Futures attempt.
    expect((await service.sync({ id: first.connection.id })).connection.futuresError).toBe('EXCHANGE_FUTURES_AUTH');
    vi.mocked(client.snapshot).mockResolvedValueOnce({ ...snapshot, futures: { balances: [], income: [], truncated: false }, positions: [] });
    expect((await service.enableFutures({ id: first.connection.id })).connection.futuresError).toBeUndefined();
    await expect(service.enableFutures({ id: first.connection.id, apiKey: 'injected' })).rejects.toThrow('VALIDATION_ERROR');
  });
  it('validates the requested markets when testing a key', async () => {
    const { service, client } = fixture();
    const credentials = { provider: input.provider, region: input.region, apiKey: input.apiKey, apiSecret: input.apiSecret };
    await service.test({ ...credentials, categories: ['spot', 'linear'] });
    expect(client.test).toHaveBeenCalledWith(credentials, ['spot', 'linear']);
    for (const categories of [[], ['inverse'], ['arbitrary'], 'linear']) await expect(service.test({ ...credentials, categories })).rejects.toThrow('VALIDATION_ERROR');
  });
  it('validates main-process inputs and rejects arbitrary providers, hosts and unsupported products', () => {
    expect(exchangeConnectInput(input)).toEqual(input);
    for (const change of [{ region: 'http://evil' }, { provider: 'other' }, { apiKey: 'bad\r\nheader' }, { categories: ['inverse'] }, { symbols: [] }, { historyDays: 0 }, { historyDays: 91 }, { symbols: ['../BTC'] }, { endpoint: 'https://evil' }]) expect(() => exchangeConnectInput({ ...input, ...change })).toThrow('VALIDATION_ERROR');
    const { name: _name, categories: _categories, symbols: _symbols, historyDays: _days, ...keys } = input;
    expect(exchangeCredentials(keys)).toMatchObject({ provider: 'binance' });
    expect(exchangeConnectInput({ ...input, provider: 'bybit', region: 'kazakhstan', symbols: [], categories: ['spot', 'linear', 'inverse'] })).toMatchObject({ region: 'kazakhstan' });
  });
  it('stores secrets encrypted, exposes no credentials and keeps crypto fills out of trade P&L', async () => {
    const { service, db } = fixture();
    const result = await service.connect(input);
    expect(result.connection.executionCount).toBe(1);
    expect(result.executions[0].externalId).toBe('9007199254740993');
    expect(result.connection.balances[0].walletBalance).toBe('0.000000001');
    const stored = db.prepare('SELECT credentials,identity_hash FROM exchange_connections').get() as { credentials: Buffer; identity_hash: string };
    expect(stored.credentials.toString()).not.toContain(input.apiSecret); expect(stored.identity_hash).not.toBe('42');
    expect(JSON.stringify(service.list())).not.toMatch(/private-api|credentials|accountIdentity/);
    expect((db.prepare('SELECT count(*) AS count FROM trades').get() as { count: number }).count).toBe(0);
    expect((db.prepare('SELECT count(*) AS count FROM accounts').get() as { count: number }).count).toBe(0);
  });
  it('requires encryption before touching the exchange for a persistent connection', async () => {
    const { service, cipher, client, db } = fixture(); cipher.available = () => false;
    await expect(service.connect(input)).rejects.toThrow('ENCRYPTION_UNAVAILABLE');
    expect(client.snapshot).not.toHaveBeenCalled(); expect(service.list()).toEqual([]);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('deduplicates fills across syncs while retaining history outside the new response', async () => {
    const { service, client } = fixture(); const first = await service.connect(input);
    await service.sync({ id: first.connection.id });
    expect(service.get({ id: first.connection.id }).totalExecutions).toBe(1);
    vi.mocked(client.snapshot).mockResolvedValueOnce({ ...snapshot, executions: [] });
    expect((await service.sync({ id: first.connection.id })).totalExecutions).toBe(1);
  });
  it('restores old snapshots as unknown positions and replaces open positions after closing', async () => {
    const { service, db, client } = fixture();
    const first = await service.connect({ ...input, provider: 'bybit', categories: ['linear'] });
    const old = { ...snapshot } as Partial<ExchangeFetchResult>; delete old.positions;
    db.prepare('UPDATE exchange_connections SET snapshot_json=? WHERE id=?').run(JSON.stringify(old), first.connection.id);
    expect(service.get({ id: first.connection.id }).connection.positions).toBeNull();
    const position = { symbol: 'BTCUSDT', category: 'linear' as const, positionIndex: 1 as const, side: 'buy' as const, quantity: '0.000000001', entryPrice: '63000', markPrice: '64000', unrealizedPnl: '0.000001', pnlAsset: 'USDT', stopLoss: null, takeProfit: null };
    vi.mocked(client.snapshot).mockResolvedValueOnce({ ...snapshot, positions: [position] });
    expect((await service.sync({ id: first.connection.id })).connection.positions).toEqual([position]);
    vi.mocked(client.snapshot).mockResolvedValueOnce({ ...snapshot, positions: [] });
    expect((await service.sync({ id: first.connection.id })).connection.positions).toEqual([]);
  });
  it('disconnects locally, retains cached balances/history, and reconnects with rotated same-account keys', async () => {
    const { service, db } = fixture(); const first = await service.connect(input), id = first.connection.id;
    expect(service.disconnect({ id })).toMatchObject({ connection: { hasCredentials: false, syncStatus: 'disconnected' }, totalExecutions: 1 });
    expect((db.prepare('SELECT credentials FROM exchange_connections WHERE id=?').get(id) as { credentials: null }).credentials).toBeNull();
    await expect(service.sync({ id })).rejects.toThrow('CREDENTIALS_UNAVAILABLE');
    expect((await service.connect({ ...input, id, apiKey: 'rotated-key', apiSecret: 'rotated-secret' })).connection).toMatchObject({ id, hasCredentials: true, syncStatus: 'connected' });
    expect(service.list()).toHaveLength(1);
  });
  it('rejects duplicate account identity and cross-account reconnect without replacing data', async () => {
    const { service, client } = fixture(); const first = await service.connect(input);
    await expect(service.connect({ ...input, apiKey: 'rotated-key' })).rejects.toThrow('EXCHANGE_DUPLICATE');
    vi.mocked(client.snapshot).mockResolvedValueOnce({ ...snapshot, accountIdentity: '999' });
    await expect(service.connect({ ...input, id: first.connection.id })).rejects.toThrow('EXCHANGE_ACCOUNT_MISMATCH');
    expect(service.list()).toHaveLength(1); expect(service.get({ id: first.connection.id }).totalExecutions).toBe(1);
  });
  it('keeps the last successful data on sync failure and exposes a sanitized code', async () => {
    const { service, client } = fixture(); const first = await service.connect(input);
    vi.mocked(client.snapshot).mockRejectedValueOnce(new Error(`remote response contains ${input.apiSecret}`));
    const result = await service.result(() => service.sync({ id: first.connection.id }));
    expect(result).toEqual({ ok: false, error: { code: 'EXCHANGE_SYNC_FAILED' } });
    expect(service.list()[0]).toMatchObject({ syncStatus: 'error', syncError: 'EXCHANGE_SYNC_FAILED', lastSyncedAt: first.connection.lastSyncedAt, executionCount: 1 });
  });
  it('rejects concurrent deletion/disconnect while a sync is in flight', async () => {
    const { service, client } = fixture(); const first = await service.connect(input), id = first.connection.id;
    let resolve!: (value: ExchangeFetchResult) => void;
    vi.mocked(client.snapshot).mockReturnValueOnce(new Promise<ExchangeFetchResult>(done => { resolve = done; }));
    const pending = service.sync({ id });
    expect(() => service.delete({ id })).toThrow('EXCHANGE_BUSY'); expect(() => service.disconnect({ id })).toThrow('EXCHANGE_BUSY');
    await expect(service.sync({ id })).rejects.toThrow('EXCHANGE_BUSY');
    resolve(snapshot); await pending;
    expect(service.delete({ id })).toEqual({ id });
  });
  it('cascades local fills when deleting a connection', async () => {
    const { service, db } = fixture(); const first = await service.connect(input);
    service.delete({ id: first.connection.id });
    expect(service.list()).toEqual([]);
    expect(db.prepare('SELECT * FROM exchange_executions').all()).toEqual([]);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('validates and paginates local history deterministically', async () => {
    const { service, client } = fixture();
    vi.mocked(client.snapshot).mockResolvedValueOnce({ ...snapshot, executions: Array.from({ length: 4 }, (_, i) => ({ ...snapshot.executions[0], externalId: String(i), occurredAt: new Date(time - i * 1000).toISOString() })) });
    const first = await service.connect(input), id = first.connection.id;
    expect(service.get({ id, offset: 1, limit: 2 })).toMatchObject({ totalExecutions: 4, offset: 1, limit: 2, executions: [{ externalId: '1' }, { externalId: '2' }] });
    expect(() => service.get({ id, limit: 501 })).toThrow('VALIDATION_ERROR'); expect(() => service.get({ id, offset: -1 })).toThrow('VALIDATION_ERROR');
  });
  it('does not use a closed database when a request completes after app shutdown', async () => {
    const { service, client, db } = fixture(); const first = await service.connect(input);
    let resolve!: (value: ExchangeFetchResult) => void;
    vi.mocked(client.snapshot).mockReturnValueOnce(new Promise<ExchangeFetchResult>(done => { resolve = done; }));
    const pending = service.sync({ id: first.connection.id });
    service.stop(); db.close(); resolve(snapshot);
    await expect(pending).rejects.toThrow('EXCHANGE_SYNC_FAILED');
  });
});
