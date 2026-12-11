import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { BridgeContract, BrokerCredentials, ImportedTrade, Mt5AccountInfo, Mt5Deal } from '../shared/mt5.js';
import { openDatabase } from './db.js';
import { BrokerService, type StatementFile } from './broker-service.js';
import type { CredentialCipher } from './broker-security.js';
import { createAccount, createTransaction, deleteAccount, getAccount, setAccountIdentityDecoder, updateAccount } from './accounts.js';
import { brokerMoney, importBrokerCash, insertImportedTrades } from './broker-ledger.js';
import type { Mt5Client } from './mt5-client.js';

const input: BrokerCredentials = { login: '123456789012345678', server: 'XMGlobal-MT5 Test', password: 'investor-secret-no-logs', terminalPath: '' };
const accountInfo: Mt5AccountInfo = { login: input.login, server: input.server, currency: 'USD', trade_mode: 2, balance: 1023, equity: 1033, trade_allowed: false };
const at = Date.parse('2026-01-01T00:00:00Z');
const deal = (ticket: string, overrides: Partial<Mt5Deal> = {}): Mt5Deal => ({ ticket, order: ticket, position_id: '100', time: at / 1000, time_msc: at,
  type: 0, entry: 0, volume: 1, price: 1.1, profit: 0, commission: 0, swap: 0, fee: 0, symbol: 'EURUSD', comment: '', ...overrides });
const history = [deal('10', { type: 2, position_id: '0', symbol: '', volume: 0, price: 0, profit: 1000 }),
  deal('11', { commission: -1, time_msc: at + 1000 }),
  deal('12', { type: 1, entry: 1, price: 1.2, profit: 25, commission: -1, time_msc: at + 2000 })];
const manual = { name: 'Manual', broker: '', currency: 'USD' as const, type: 'real' as const, startingBalanceMinor: 0 };
let db: Database.Database;
let service: BrokerService;
let info: Mt5AccountInfo;
let deals: Mt5Deal[];
let createClient: ReturnType<typeof vi.fn>;
let pickStatement: ReturnType<typeof vi.fn<() => Promise<StatementFile | null>>>;
let cipher: CredentialCipher;
let request: Mt5Client['request'];

beforeEach(() => {
  db = openDatabase(':memory:'); info = { ...accountInfo }; deals = structuredClone(history);
  const key = randomBytes(32);
  cipher = {
    available: () => true,
    encrypt: value => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); const body = Buffer.concat([c.update(value, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]); },
    decrypt: value => { const c = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12)); c.setAuthTag(value.subarray(12, 28)); return Buffer.concat([c.update(value.subarray(28)), c.final()]).toString('utf8'); },
  };
  request = async <C extends keyof BridgeContract>(command: C): Promise<BridgeContract[C]['response']> => {
    const value = command === 'connect' || command === 'account_info' ? info : command === 'history_deals' ? deals : command === 'positions' ? [] : null;
    return structuredClone(value) as BridgeContract[C]['response'];
  };
  createClient = vi.fn(async () => ({ request: (command: keyof BridgeContract, params: never) => request(command, params), close: vi.fn() }) as Mt5Client);
  pickStatement = vi.fn(async () => null);
  service = new BrokerService(db, { createClient, pickStatement, cipher, platform: 'win32' });
  setAccountIdentityDecoder(service.decodeIdentity);
});
afterEach(() => { service.stop(); db.close(); setAccountIdentityDecoder(() => null); vi.useRealTimers(); });

describe('broker integration with isolated SQLite and a read-only mock bridge', () => {
  it('tests without saving secrets or accounts', async () => {
    expect(await service.test(input)).toMatchObject({ login: input.login, currency: 'USD', type: 'real', readOnly: true });
    expect(db.prepare('SELECT count(*) AS n FROM accounts').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT count(*) AS n FROM broker_credentials').get()).toEqual({ n: 0 });
  });
  it('encrypts credentials and identity, imports history, preserves exact IDs and deduplicates a repeat sync', async () => {
    const details = await service.connect({ ...input, name: 'XM' });
    const id = details.account.id;
    expect(details.account).toMatchObject({ source: 'mt5', brokerLogin: input.login, brokerServer: input.server, hasCredentials: true,
      currentBalanceMinor: 102300, brokerBalanceMinor: 102300, brokerEquityMinor: 103300, syncStatus: 'synced' });
    expect(details.needsReviewCount).toBe(1);
    expect(db.prepare('SELECT source,external_ticket,needs_review,strategy_id FROM trades').get()).toEqual({ source: 'mt5', external_ticket: '12', needs_review: 1, strategy_id: null });
    expect(details.transactions).toHaveLength(1);
    const stored = db.prepare('SELECT a.broker_login,a.broker_server,c.encrypted_data FROM accounts a JOIN broker_credentials c ON c.account_id=a.id').get() as Record<string, unknown>;
    expect(JSON.stringify(stored)).not.toContain(input.password);
    expect(stored.broker_login).not.toBe(input.login);
    expect(stored.broker_server).not.toBe(input.server);
    expect(cipher.decrypt(stored.encrypted_data as Buffer)).toBe(JSON.stringify(input));
    const repeated = await service.sync({ id });
    expect(repeated).toMatchObject({ added: 0, duplicates: 1 });
    expect(repeated.details.account.currentBalanceMinor).toBe(102300);
    expect(repeated.details.transactions).toHaveLength(1);
  });
  it('detects Demo and rejects ambiguous contest modes and unsupported currencies', async () => {
    info.trade_mode = 0;
    expect((await service.connect({ ...input, name: 'Practice' })).account.type).toBe('demo');
    info.trade_mode = 1;
    expect(await service.result(() => service.test(input))).toEqual({ ok: false, error: 'UNSUPPORTED_ACCOUNT_MODE' });
    info.trade_mode = 2; info.currency = 'USC';
    expect(await service.result(() => service.test(input))).toEqual({ ok: false, error: 'UNSUPPORTED_CURRENCY' });
  });
  it('keeps manual accounts usable with missing Python, wrong credentials, or unavailable encryption', async () => {
    createClient.mockRejectedValue(new Error('MT5_PYTHON_MISSING'));
    expect(await service.result(() => service.test(input))).toEqual({ ok: false, error: 'MT5_PYTHON_MISSING' });
    const details = createAccount(db, manual);
    expect(createTransaction(db, { accountId: details.account.id, type: 'deposit', amountMinor: 100, occurredAt: new Date().toISOString(), note: '' }).account.currentBalanceMinor).toBe(100);
    cipher.available = () => false;
    expect(await service.result(() => service.connect({ ...input, name: 'XM' }))).toEqual({ ok: false, error: 'ENCRYPTION_UNAVAILABLE' });
    expect(db.prepare('SELECT count(*) AS n FROM broker_credentials').get()).toEqual({ n: 0 });
  });
  it('does not overwrite last successful data on failure or leak raw secret-bearing errors', async () => {
    const { account } = await service.connect({ ...input, name: 'XM' });
    createClient.mockRejectedValue(new Error(`diagnostic ${input.password}`));
    expect(await service.result(() => service.sync({ id: account.id }))).toEqual({ ok: false, error: 'SYNC_FAILED' });
    expect(getAccount(db, { id: account.id }).account).toMatchObject({ syncStatus: 'error', syncError: 'SYNC_FAILED', currentBalanceMinor: 102300, lastSyncedAt: account.lastSyncedAt });
    expect(JSON.stringify(db.prepare('SELECT * FROM accounts').all())).not.toContain(input.password);
  });
  it('blocks mismatched identities, duplicate connections and attaching a funded manual ledger', async () => {
    info.login = '999';
    expect(await service.result(() => service.connect({ ...input, name: 'XM' }))).toEqual({ ok: false, error: 'MT5_ACCOUNT_MISMATCH' });
    info = { ...accountInfo };
    await service.connect({ ...input, name: 'XM' });
    expect(await service.result(() => service.connect({ ...input, name: 'Duplicate' }))).toEqual({ ok: false, error: 'IMPORT_ACCOUNT_MISMATCH' });
    const funded = createAccount(db, { ...manual, startingBalanceMinor: 100 });
    expect(await service.result(() => service.connect({ ...input, login: '4321', name: 'XM', accountId: funded.account.id }))).toEqual({ ok: false, error: 'ACCOUNT_HAS_HISTORY' });
  });
  it('locks broker ledger edits, forgets credentials on disconnect and cascades them on deletion', async () => {
    const { account } = await service.connect({ ...input, name: 'XM' });
    expect(() => updateAccount(db, { ...manual, id: account.id, startingBalanceMinor: 1 })).toThrow('BROKER_ACCOUNT_LOCKED');
    expect(() => createTransaction(db, { accountId: account.id, type: 'deposit', amountMinor: 100, occurredAt: new Date().toISOString(), note: '' })).toThrow('BROKER_ACCOUNT_LOCKED');
    await service.interval({ id: account.id, minutes: 5 });
    const detached = await service.disconnect({ id: account.id });
    expect(detached.account).toMatchObject({ syncStatus: 'disconnected', hasCredentials: false, syncIntervalMinutes: 0 });
    expect(detached.needsReviewCount).toBe(1);
    await service.connect({ ...input, name: 'Again', accountId: account.id });
    deleteAccount(db, { id: account.id });
    expect(db.prepare('SELECT count(*) AS n FROM broker_credentials').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT count(*) AS n FROM trades').get()).toEqual({ n: 0 });
  });
  it('rejects overlapping terminal sessions and disables mutation while syncing', async () => {
    const { account } = await service.connect({ ...input, name: 'XM' });
    let finish!: (client: Mt5Client) => void;
    createClient.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const sync = service.sync({ id: account.id });
    expect(await service.result(() => service.test(input))).toEqual({ ok: false, error: 'BROKER_BUSY' });
    expect(() => deleteAccount(db, { id: account.id })).toThrow('BROKER_BUSY');
    finish({ request, close() {} });
    await sync;
  });
  it('rolls back malformed history and preserves saved account on atomic failure', async () => {
    const { account } = await service.connect({ ...input, name: 'XM' });
    deals.push(deal('13', { type: 2, position_id: '0', symbol: '', price: 0, profit: 1e100 }));
    expect((await service.result(() => service.sync({ id: account.id }))).ok).toBe(false);
    expect(getAccount(db, { id: account.id }).account.currentBalanceMinor).toBe(102300);
    expect(db.prepare('SELECT count(*) AS n FROM transactions').get()).toEqual({ n: 1 });
  });
  it('imports only after confirmation and deduplicates repeated files by ticket', async () => {
    const id = createAccount(db, manual).account.id;
    pickStatement.mockResolvedValue({ fileName: 'history.csv', format: 'csv', content: 'Ticket,Open Time,Type,Size,Item,Price,Close Time,Price,Commission,Swap,Profit\n555,2026.01.01 12:00:00,buy,1,EURUSD,1.10,2026.01.02 12:00:00,1.11,-1,0,10' });
    const preview = await service.importPreview({ id, utcOffsetMinutes: 120 });
    expect(preview).toMatchObject({ total: 1, duplicates: 0 });
    expect(db.prepare('SELECT count(*) AS n FROM trades').get()).toEqual({ n: 0 });
    const report = await service.importConfirm({ id, token: preview!.token });
    expect(report.added).toBe(1);
    expect(report.details.account).toMatchObject({ source: 'import', currentBalanceMinor: 900 });
    expect(report.details.needsReviewCount).toBe(1);
    expect(await service.result(() => service.importConfirm({ id, token: preview!.token }))).toEqual({ ok: false, error: 'IMPORT_EXPIRED' });
    expect(await service.importPreview({ id, utcOffsetMinutes: 120 })).toMatchObject({ total: 0, duplicates: 1 });
  });
  it('handles canceled import and rechecks changed currency before confirmation', async () => {
    const id = createAccount(db, manual).account.id;
    expect(await service.importPreview({ id, utcOffsetMinutes: 0 })).toBeNull();
    expect(await service.result(() => service.importPreview({ id, utcOffsetMinutes: 900 }))).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    pickStatement.mockResolvedValue({ fileName: 'history.csv', format: 'csv', content: 'Ticket,Open Time,Type,Size,Item,Price,Close Time,Price,Commission,Swap,Profit\n555,2026.01.01 12:00:00,buy,1,EURUSD,1.10,2026.01.02 12:00:00,1.11,-1,0,10' });
    const preview = await service.importPreview({ id, utcOffsetMinutes: 0 });
    updateAccount(db, { ...manual, id, currency: 'EUR' });
    expect(await service.result(() => service.importConfirm({ id, token: preview!.token }))).toEqual({ ok: false, error: 'IMPORT_ACCOUNT_MISMATCH' });
  });
  it('prevents double P&L when the same MT5 position is later seen as deal rows', () => {
    const id = createAccount(db, manual).account.id;
    const position: ImportedTrade = { externalTicket: '100', externalPositionId: '100', ticketKind: 'position', symbol: 'EURUSD', side: 'buy', volume: 1, entryPrice: 1.1, exitPrice: 1.2, openedAt: new Date(at).toISOString(), closedAt: new Date(at + 2000).toISOString(), pnlMinor: 2300, reviewReason: null };
    expect(insertImportedTrades(db, id, [position], 'import').added).toBe(1);
    expect(insertImportedTrades(db, id, [{ ...position, externalTicket: '12', ticketKind: 'deal' }], 'mt5')).toEqual({ added: 0, duplicates: 1 });
    expect(getAccount(db, { id }).account.currentBalanceMinor).toBe(2300);
    expect(() => insertImportedTrades(db, id, [{ ...position, externalTicket: '13', ticketKind: 'deal', volume: 0.5, pnlMinor: 1150 }], 'mt5')).toThrow('IMPORT_TICKET_CONFLICT');
  });
  it('revalidates manual history changed while connecting, without changing its currency or source', async () => {
    const id = createAccount(db, manual).account.id;
    let finish!: (client: Mt5Client) => void;
    createClient.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = service.result(() => service.connect({ ...input, name: 'XM', accountId: id }));
    createTransaction(db, { accountId: id, type: 'deposit', amountMinor: 500, occurredAt: new Date().toISOString(), note: '' });
    finish({ request, close() {} });
    expect(await pending).toEqual({ ok: false, error: 'ACCOUNT_HAS_HISTORY' });
    expect(getAccount(db, { id }).account).toMatchObject({ source: 'manual', currentBalanceMinor: 500, hasCredentials: false });
  });
  it('does not send credentials if shutdown happens during Python startup', async () => {
    let finish!: (client: Mt5Client) => void;
    createClient.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = service.result(() => service.test(input));
    service.stop();
    const send = vi.fn(), close = vi.fn();
    finish({ request: send, close });
    expect(await pending).toEqual({ ok: false, error: 'SYNC_FAILED' });
    expect(send).not.toHaveBeenCalled(); expect(close).toHaveBeenCalledOnce();
  });
  it('rounds decimal broker money exactly, imports interest, and excludes credit/canceled trades', () => {
    expect(brokerMoney(10.075)).toBe(1008);
    expect(brokerMoney(-10.075)).toBe(-1008);
    const id = createAccount(db, manual).account.id;
    importBrokerCash(db, id, [deal('15', { type: 12, profit: 5 }), deal('16', { type: 14, profit: 100 }), deal('17', { type: 3, profit: 500 })]);
    expect(getAccount(db, { id }).account.currentBalanceMinor).toBe(500);
    expect(getAccount(db, { id }).transactions).toHaveLength(1);
  });
  it('runs opt-in interval sync while the app is open, and stops it on disconnect', async () => {
    const { account } = await service.connect({ ...input, name: 'XM' });
    vi.useFakeTimers();
    await service.interval({ id: account.id, minutes: 1 });
    service.start();
    const before = createClient.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60000);
    expect(createClient.mock.calls.length).toBe(before + 1);
    await service.disconnect({ id: account.id });
    await vi.advanceTimersByTimeAsync(120000);
    expect(createClient.mock.calls.length).toBe(before + 1);
  });
});

it('uses cloud transport without Python on non-Windows, encrypts token and reuses sync/dedupe', async () => {
  service.stop();
  service = new BrokerService(db, { createClient, createCloudClient: () => ({ request, close: vi.fn() }), cipher, pickStatement, platform: 'linux' });
  const cloud = { ...input, password: '', provider: 'metaapi', token: 'private-cloud-token', cloudAccountId: 'abc-123', region: 'london' };
  const details = await service.connect({ ...cloud, name: 'Cloud XM' });
  expect(createClient).not.toHaveBeenCalled();
  expect(details.account.broker).toBe('XM (MetaApi Cloud)');
  expect(details.account.brokerBalanceMinor).toBe(102300);
  const saved = db.prepare('SELECT encrypted_data AS data FROM broker_credentials WHERE account_id=?').get(details.account.id) as { data: Buffer };
  expect(saved.data.includes(Buffer.from(cloud.token))).toBe(false);
  expect(JSON.parse(cipher.decrypt(saved.data))).toMatchObject({ provider: 'metaapi', token: cloud.token });
  expect((await service.sync({ id: details.account.id })).duplicates).toBe(1);
  await service.interval({ id: details.account.id, minutes: 5 });
  await service.disconnect({ id: details.account.id });
  expect((await service.result(() => service.sync({ id: details.account.id })))).toEqual({ ok: false, error: 'CREDENTIALS_UNAVAILABLE' });
});
