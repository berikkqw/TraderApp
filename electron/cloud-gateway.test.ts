import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { BridgeContract, CloudBrokerLoginRequest, Mt5AccountInfo } from '../shared/mt5.js';
import type { CredentialCipher } from './broker-security.js';
import { openDatabase } from './db.js';
import { BrokerService } from './broker-service.js';
import { CloudProvisioningRejected, type CloudAccount, type CloudProvisioning } from './metaapi-provisioning.js';
import { setAccountIdentityDecoder } from './accounts.js';

const input: CloudBrokerLoginRequest = { name: 'Funded challenge', broker: 'Example Prop', login: '123456789012345678',
  server: 'ExampleProp-MT5', password: 'investor-password-sensitive', consent: true };
const setup = { token: 'gateway-token-sensitive', region: 'london' };
const remote: CloudAccount = { id: 'remote-account-id', login: input.login, server: input.server, region: 'london',
  version: 5, type: 'cloud-g2', state: 'DEPLOYED', connectionStatus: 'CONNECTED' };
let db: Database.Database, service: BrokerService, cipher: CredentialCipher;
let find: ReturnType<typeof vi.fn<CloudProvisioning['find']>>;
let get: ReturnType<typeof vi.fn<CloudProvisioning['get']>>;
let create: ReturnType<typeof vi.fn<CloudProvisioning['create']>>;
let close: ReturnType<typeof vi.fn>, local: ReturnType<typeof vi.fn>;
let info: Mt5AccountInfo;
function start(): BrokerService {
  const service = new BrokerService(db, {
    cipher, createClient: local, pickStatement: async () => null,
    createProvisioningClient: () => ({ find, get, create, close }),
    createCloudClient: () => ({ close: vi.fn(), request: async <C extends keyof BridgeContract>(command: C): Promise<BridgeContract[C]['response']> => {
      const value = command === 'connect' || command === 'account_info' ? info : command === 'positions' || command === 'history_deals' ? [] : null;
      return structuredClone(value) as BridgeContract[C]['response'];
    } }),
  });
  setAccountIdentityDecoder(service.decodeIdentity);
  return service;
}
function savedRequest(): { transaction_id: string; state: { body?: { password: string }; remoteId?: string; nextAttempt?: number } } {
  const saved = db.prepare('SELECT transaction_id,encrypted_data FROM broker_cloud_requests').get() as { transaction_id: string; encrypted_data: Buffer };
  return { transaction_id: saved.transaction_id, state: JSON.parse(cipher.decrypt(saved.encrypted_data)) };
}
beforeEach(() => {
  db = openDatabase(':memory:');
  const key = randomBytes(32);
  cipher = {
    available: () => true,
    encrypt: value => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); const body = Buffer.concat([c.update(value, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]); },
    decrypt: value => { const c = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12)); c.setAuthTag(value.subarray(12, 28)); return Buffer.concat([c.update(value.subarray(28)), c.final()]).toString('utf8'); },
  };
  info = { login: input.login, server: input.server, currency: 'USD', trade_mode: 0, balance: 50000, equity: 50100, trade_allowed: false };
  find = vi.fn(async () => null); get = vi.fn(async () => structuredClone(remote)); create = vi.fn(async () => ({ id: remote.id })); close = vi.fn();
  local = vi.fn(async () => { throw new Error('LOCAL_TERMINAL_MUST_NOT_RUN'); });
  service = start();
});
afterEach(() => { service.stop(); db.close(); setAccountIdentityDecoder(() => null); vi.useRealTimers(); });

describe('encrypted cloud gateway and MetaTrader-style login', () => {
  it('saves configuration encrypted without network calls or returning secrets', async () => {
    expect(await service.cloudStatus()).toEqual({ configured: false, region: null });
    expect(await service.cloudConfigure(setup)).toEqual({ configured: true, region: 'london' });
    const row = db.prepare('SELECT * FROM broker_cloud_gateway').get() as { encrypted_data: Buffer };
    expect(row.encrypted_data.toString()).not.toContain(setup.token);
    expect(JSON.parse(cipher.decrypt(row.encrypted_data))).toEqual(setup);
    expect(find).not.toHaveBeenCalled(); expect(create).not.toHaveBeenCalled();
  });
  it('requires explicit consent and setup before any external call', async () => {
    expect(() => service.cloudLogin({ ...input, consent: false })).toThrow('METAAPI_CONSENT_REQUIRED');
    await expect(service.cloudLogin(input)).rejects.toThrow('METAAPI_SETUP_REQUIRED');
    expect(find).not.toHaveBeenCalled(); expect(create).not.toHaveBeenCalled();
  });
  it('fails closed if encryption is unavailable', async () => {
    cipher.available = () => false;
    await expect(service.cloudConfigure(setup)).rejects.toThrow('ENCRYPTION_UNAVAILABLE');
    expect(create).not.toHaveBeenCalled();
  });
  it('rejects extra fields, invalid identity, secrets with header injection and injected region', async () => {
    await expect(service.cloudConfigure({ ...setup, region: 'london.evil/path' })).rejects.toThrow('VALIDATION_ERROR');
    await expect(service.cloudConfigure({ ...setup, token: 'secret\r\nheader' })).rejects.toThrow('VALIDATION_ERROR');
    expect(() => service.cloudLogin({ ...input, login: 'unsafe', extra: true })).toThrow('VALIDATION_ERROR');
    expect(create).not.toHaveBeenCalled();
  });
  it('creates only MT5 cloud-g2, verifies investor mode, persists broker label and imports reported balances', async () => {
    await service.cloudConfigure(setup);
    const result = await service.cloudLogin(input);
    expect(result.account).toMatchObject({ broker: 'Example Prop', name: input.name, source: 'mt5', type: 'demo',
      brokerBalanceMinor: 5000000, brokerEquityMinor: 5010000, brokerLogin: input.login, brokerServer: input.server });
    expect(create.mock.calls[0][2]).toEqual({ name: input.name, login: input.login, password: input.password, server: input.server,
      region: setup.region, type: 'cloud-g2', platform: 'mt5', magic: 0 });
    expect(create.mock.calls[0][1]).toMatch(/^[a-f0-9]{32}$/);
    expect(local).not.toHaveBeenCalled();
    const stored = db.prepare('SELECT encrypted_data FROM broker_credentials').get() as { encrypted_data: Buffer };
    const credentials = JSON.parse(cipher.decrypt(stored.encrypted_data));
    expect(credentials).toMatchObject({ password: '', provider: 'metaapi', token: setup.token, cloudAccountId: remote.id });
    expect(JSON.stringify(result)).not.toContain(setup.token); expect(JSON.stringify(result)).not.toContain(input.password);
    expect(savedRequest().state).toMatchObject({ remoteId: remote.id }); expect(savedRequest().state.body).toBeUndefined();
  });
  it('reuses a matching existing cloud session without resending its password', async () => {
    await service.cloudConfigure(setup); find.mockResolvedValue(remote);
    await service.cloudLogin(input);
    expect(create).not.toHaveBeenCalled();
    expect(find).toHaveBeenCalledWith(setup.token, input.login, input.server);
  });
  it.each([true, undefined])('never saves a cloud account without positively confirmed read-only mode (%s)', async tradeAllowed => {
    await service.cloudConfigure(setup); info.trade_allowed = tradeAllowed;
    await expect(service.cloudLogin(input)).rejects.toThrow('METAAPI_READ_ONLY_REQUIRED');
    expect(db.prepare('SELECT count(*) AS n FROM accounts').get()).toEqual({ n: 0 });
    expect(savedRequest().state.remoteId).toBe(remote.id);
    info.trade_allowed = false;
    await service.cloudLogin(input);
    expect(create).toHaveBeenCalledTimes(1);
  });
  it('retains returned remote id until cloud startup finishes, with no further create/deploy call', async () => {
    await service.cloudConfigure(setup); get.mockResolvedValueOnce({ ...remote, state: 'DEPLOYING', connectionStatus: 'DISCONNECTED' });
    await expect(service.cloudLogin(input)).rejects.toThrow('METAAPI_NOT_READY');
    await service.cloudLogin(input);
    expect(create).toHaveBeenCalledTimes(1); expect(get).toHaveBeenCalledTimes(2);
  });
  it('persists and respects Retry-After across restart; retries the exact original body and transaction id', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await service.cloudConfigure(setup);
    create.mockResolvedValueOnce({ pendingUntil: Date.now() + 60_000 });
    await expect(service.cloudLogin(input)).rejects.toThrow('METAAPI_PROVISIONING_PENDING');
    const receipt = savedRequest();
    expect(receipt.state.body?.password).toBe(input.password);
    expect((db.prepare('SELECT encrypted_data FROM broker_cloud_requests').get() as { encrypted_data: Buffer }).encrypted_data.toString()).not.toContain(input.password);
    service.stop(); service = start();
    await expect(service.cloudLogin({ ...input, password: 'a-different-password' })).rejects.toThrow('METAAPI_PROVISIONING_PENDING');
    expect(create).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 60_001);
    await service.cloudLogin({ ...input, password: 'a-different-password' });
    expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
    expect(savedRequest().transaction_id).toBe(receipt.transaction_id);
  });
  it('retains unknown timeout outcome and replays safely instead of blind recreation', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); await service.cloudConfigure(setup);
    create.mockRejectedValueOnce(new Error('METAAPI_NETWORK'));
    await expect(service.cloudLogin(input)).rejects.toThrow('METAAPI_NETWORK');
    const receipt = savedRequest(); vi.setSystemTime(Date.now() + 10_001);
    service.stop(); service = start(); await service.cloudLogin(input);
    expect(create.mock.calls[1][1]).toBe(receipt.transaction_id);
    expect(create.mock.calls[1][2]).toEqual(create.mock.calls[0][2]);
  });
  it('scrubs a definitely rejected transaction and allows corrected explicit credentials', async () => {
    await service.cloudConfigure(setup);
    create.mockRejectedValueOnce(new CloudProvisioningRejected('MT5_AUTH_FAILED'));
    await expect(service.cloudLogin(input)).rejects.toThrow('MT5_AUTH_FAILED');
    expect(db.prepare('SELECT count(*) AS n FROM broker_cloud_requests').get()).toEqual({ n: 0 });
    await service.cloudLogin({ ...input, password: 'corrected-investor-password' });
    expect(create.mock.calls[1][1]).not.toBe(create.mock.calls[0][1]);
    expect(create.mock.calls[1][2].password).toBe('corrected-investor-password');
  });
  it('preserves a pending transaction on replay authentication error, avoiding duplicates after token expiry', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); await service.cloudConfigure(setup);
    create.mockResolvedValueOnce({ pendingUntil: Date.now() + 10_000 }).mockRejectedValueOnce(new Error('METAAPI_AUTH'));
    await expect(service.cloudLogin(input)).rejects.toThrow('METAAPI_PROVISIONING_PENDING');
    const receipt = savedRequest(); vi.setSystemTime(Date.now() + 10_001);
    await expect(service.cloudLogin(input)).rejects.toThrow('METAAPI_AUTH');
    expect(savedRequest().transaction_id).toBe(receipt.transaction_id);
  });
  it('does not provision duplicates when gateway token changes during an unresolved request', async () => {
    await service.cloudConfigure(setup); create.mockResolvedValueOnce({ pendingUntil: Date.now() + 10_000 });
    await expect(service.cloudLogin(input)).rejects.toThrow('METAAPI_PROVISIONING_PENDING');
    await service.cloudConfigure({ ...setup, token: 'different-token' });
    await expect(service.cloudLogin(input)).rejects.toThrow('METAAPI_PROVISIONING_PENDING');
    expect(create).toHaveBeenCalledTimes(1);
  });
  it.each([{ login: '987' }, { server: 'Different-MT5' }, { version: 4 }, { type: 'cloud-g1' }])('rejects mismatched/unsupported existing cloud account %j', async change => {
    await service.cloudConfigure(setup); find.mockResolvedValue({ ...remote, ...change });
    await expect(service.cloudLogin(input)).rejects.toThrow();
    expect(create).not.toHaveBeenCalled();
    expect(db.prepare('SELECT count(*) AS n FROM accounts').get()).toEqual({ n: 0 });
  });
  it('rejects duplicate local identity before another external request', async () => {
    await service.cloudConfigure(setup); await service.cloudLogin(input);
    find.mockClear(); create.mockClear(); get.mockClear();
    await expect(service.cloudLogin(input)).rejects.toThrow('IMPORT_ACCOUNT_MISMATCH');
    expect(find).not.toHaveBeenCalled(); expect(create).not.toHaveBeenCalled(); expect(get).not.toHaveBeenCalled();
  });
  it('forgets only gateway settings without deleting accounts or their local read-only sync credentials', async () => {
    await service.cloudConfigure(setup); const details = await service.cloudLogin(input);
    expect(await service.cloudClear()).toEqual({ configured: false, region: null });
    expect(db.prepare('SELECT count(*) AS n FROM broker_cloud_gateway').get()).toEqual({ n: 0 });
    expect((await service.sync({ id: details.account.id })).details.account.hasCredentials).toBe(true);
    expect(create).toHaveBeenCalledTimes(1);
  });
});
