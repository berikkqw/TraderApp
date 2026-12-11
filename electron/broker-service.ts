import { MetaApiClient } from './metaapi-client.js';
import { CloudGateway, brokerIdentity, cloudLoginInput } from './cloud-gateway.js';
import { MetaApiProvisioningClient, type CloudProvisioning } from './metaapi-provisioning.js';
import type Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { currencies, type AccountDetails } from '../shared/accounts.js';
import type { BrokerConnectionInfo, BrokerCredentials, BrokerResult, CloudGatewayStatus, ImportPreview, MappingResult, Mt5AccountInfo, Mt5Position, SyncReport } from '../shared/mt5.js';
import { mapMt5Deals } from '../src/domain/mt5.js';
import { parseStatement } from '../src/domain/statements.js';
import { createAccount, getAccount } from './accounts.js';
import type { Mt5Client } from './mt5-client.js';
import { brokerMoney, filterImportedTrades, importBrokerCash, insertImportedTrades } from './broker-ledger.js';
import { credentials, errorCode, object, seal, text, unseal, type CredentialCipher } from './broker-security.js';
import { markBrokerLimitWarnings, syncBrokerTrades } from './broker-trades.js';

export interface StatementFile { fileName: string; content: string; format: 'html' | 'csv' }
interface Dependencies {
  createClient(): Promise<Mt5Client>;
  createCloudClient?(): Mt5Client;
  createProvisioningClient?(): CloudProvisioning;
  cipher: CredentialCipher;
  pickStatement(): Promise<StatementFile | null>;
  platform?: string;
}
interface PreviewState { accountId: string; currency: string; mapping: MappingResult; expires: number }
const credentialFields = ['login','server','password','terminalPath'];
const cloudFields = ['provider','token','cloudAccountId','region'];
const identity = (login: string, server: string) => createHash('sha256').update(`${server.trim().toLowerCase()}\0${login}`).digest('hex');

function connectionInfo(info: Mt5AccountInfo): BrokerConnectionInfo {
  if (!/^[1-9]\d{0,19}$/.test(info.login) || typeof info.server !== 'string' || !info.server) throw new Error('MT5_BRIDGE_ERROR');
  if (!(currencies as readonly string[]).includes(info.currency)) throw new Error('UNSUPPORTED_CURRENCY');
  if (info.trade_mode !== 0 && info.trade_mode !== 2) throw new Error('UNSUPPORTED_ACCOUNT_MODE');
  return { login: info.login, server: info.server, currency: info.currency as BrokerConnectionInfo['currency'],
    type: info.trade_mode === 0 ? 'demo' : 'real', balanceMinor: brokerMoney(info.balance), equityMinor: brokerMoney(info.equity),
    readOnly: typeof info.trade_allowed === 'boolean' ? !info.trade_allowed : null };
}
function validatePositions(positions: Mt5Position[]): void {
  if (!Array.isArray(positions) || positions.length > 10000) throw new Error('MT5_RESPONSE_TOO_LARGE');
  for (const row of positions) {
    if (!row || typeof row.symbol !== 'string' || !row.symbol.trim() || row.symbol.length > 100 || !/^[1-9]\d{0,19}$/.test(row.ticket) || !/^[1-9]\d{0,19}$/.test(row.identifier)
      || (row.type !== 0 && row.type !== 1) || ![row.volume,row.price_open,row.price_current,row.sl,row.tp,row.profit,row.swap,row.time,row.time_msc].every(Number.isFinite)
      || row.volume <= 0 || row.price_open <= 0 || row.sl < 0 || row.tp < 0
      || !Number.isSafeInteger(row.time_msc || row.time * 1000) || (row.time_msc || row.time * 1000) > Date.now()+60_000) throw new Error('MT5_BRIDGE_ERROR');
  }
}

/** All terminal sessions are serialized: MT5 is a shared local terminal. */
export class BrokerService {
  private busy = false;
  private stopped = false;
  private active: Mt5Client | null = null;
  private provisioning: CloudProvisioning | null = null;
  private readonly gateway: CloudGateway;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly previews = new Map<string, PreviewState>();
  private readonly nextAttempt = new Map<string, number>();
  constructor(private readonly db: Database.Database, private readonly dependencies: Dependencies) {
    this.gateway = new CloudGateway(db, dependencies.cipher);
    db.prepare("UPDATE accounts SET sync_status = 'error', sync_error = 'SYNC_FAILED' WHERE sync_status = 'syncing'").run();
  }
  decodeIdentity = (encrypted: string): string | null => {
    try { return unseal(this.dependencies.cipher, Buffer.from(encrypted, 'base64')); } catch { return null; }
  };
  async result<T>(action: () => Promise<T>): Promise<BrokerResult<T>> {
    try { return { ok: true, value: await action() }; } catch (error) { return { ok: false, error: errorCode(error) }; }
  }
  private assertRunning() { if (this.stopped) throw new Error('SYNC_FAILED'); }
  private async exclusive<T>(action: () => Promise<T>): Promise<T> {
    this.assertRunning();
    if (this.busy) throw new Error('BROKER_BUSY');
    this.busy = true;
    try { return await action(); } finally { this.busy = false; }
  }
  private async session<T>(input: BrokerCredentials, action: (client: Mt5Client, info: BrokerConnectionInfo) => Promise<T>): Promise<T> {
    if (input.provider !== 'metaapi' && (this.dependencies.platform ?? process.platform) !== 'win32') throw new Error('MT5_WINDOWS_ONLY');
    const client = input.provider === 'metaapi' ? (this.dependencies.createCloudClient?.() ?? new MetaApiClient()) : await this.dependencies.createClient();
    if (this.stopped) { client.close(); throw new Error('SYNC_FAILED'); }
    this.active = client;
    try {
      const info = connectionInfo(await client.request('connect', input));
      this.assertRunning();
      if (info.login !== input.login || info.server.toLowerCase() !== input.server.toLowerCase()) throw new Error('MT5_ACCOUNT_MISMATCH');
      if (input.provider === 'metaapi' && info.readOnly !== true) throw new Error('METAAPI_READ_ONLY_REQUIRED');
      return await action(client, info);
    } finally {
      try { await client.request('disconnect', undefined); } catch { /* Never log bridge errors or request data. */ }
      client.close(); this.active = null;
    }
  }
  test(request: unknown): Promise<BrokerConnectionInfo> {
    const input = credentials(object(request, credentialFields, cloudFields));
    return this.exclusive(() => this.session(input, async (_client, info) => info));
  }
  private async snapshot(client: Mt5Client, initial: BrokerConnectionInfo) {
    const positions = await client.request('positions', undefined);
    validatePositions(positions);
    const deals = await client.request('history_deals', { from: '1970-01-01T00:00:00.000Z', to: new Date().toISOString() });
    if (!Array.isArray(deals) || deals.length > 250000) throw new Error('MT5_RESPONSE_TOO_LARGE');
    const mapping = mapMt5Deals(deals);
    const info = connectionInfo(await client.request('account_info', undefined));
    if (info.login !== initial.login || info.server !== initial.server || info.currency !== initial.currency || info.type !== initial.type) throw new Error('MT5_ACCOUNT_MISMATCH');
    this.assertRunning();
    return { info, positions, deals, mapping };
  }
  connect(request: unknown): Promise<AccountDetails> {
    return this.exclusive(() => this.connectInternal(request));
  }
  cloudStatus(): Promise<CloudGatewayStatus> {
    this.assertRunning();
    return Promise.resolve(this.gateway.status());
  }
  cloudConfigure(request: unknown): Promise<CloudGatewayStatus> {
    return this.exclusive(async () => this.gateway.configure(request));
  }
  cloudClear(): Promise<CloudGatewayStatus> {
    return this.exclusive(async () => this.gateway.clear());
  }
  cloudLogin(request: unknown): Promise<AccountDetails> {
    const input = cloudLoginInput(request);
    return this.exclusive(async () => {
      // Reject an invalid local target before any billable cloud provisioning attempt.
      const hash = brokerIdentity(input.login, input.server);
      const duplicate = this.db.prepare('SELECT id FROM accounts WHERE broker_identity_hash=?').get(hash) as { id: string } | undefined;
      if (duplicate && duplicate.id !== input.accountId) throw new Error('IMPORT_ACCOUNT_MISMATCH');
      if (input.accountId) {
        const current = getAccount(this.db, { id: input.accountId });
        const stored = this.db.prepare('SELECT broker_identity_hash AS hash FROM accounts WHERE id=?').get(input.accountId) as { hash: string | null };
        if (stored.hash && stored.hash !== hash) throw new Error('MT5_ACCOUNT_MISMATCH');
        if (current.account.source !== 'mt5' && (current.hasHistory || current.account.startingBalanceMinor !== 0)) throw new Error('ACCOUNT_HAS_HISTORY');
      }
      const client = this.dependencies.createProvisioningClient?.() ?? new MetaApiProvisioningClient();
      this.provisioning = client;
      try {
        const credentials = await this.gateway.prepare(input, client);
        this.assertRunning();
        return await this.connectInternal(credentials);
      } finally { client.close(); this.provisioning = null; }
    });
  }
  private async connectInternal(request: unknown): Promise<AccountDetails> {
    const row = object(request, [...credentialFields, 'name'], ['accountId', 'broker', ...cloudFields]);
    const input = credentials(row);
    const name = text(row.name);
    const accountId = row.accountId === undefined ? undefined : text(row.accountId);
    const broker = row.broker === undefined ? (input.provider === 'metaapi' ? 'XM (MetaApi Cloud)' : 'XM (MetaTrader 5)') : text(row.broker);
      // Encrypt every persisted connection field before attempting to store it.
      const encrypted = seal(this.dependencies.cipher, JSON.stringify(input));
      const login = seal(this.dependencies.cipher, input.login).toString('base64');
      const server = seal(this.dependencies.cipher, input.server).toString('base64');
      const identityHash = identity(input.login, input.server);
      const validateTarget = (info?: BrokerConnectionInfo) => {
        const duplicate = this.db.prepare('SELECT id FROM accounts WHERE broker_identity_hash = ?').get(identityHash) as { id: string } | undefined;
        if (duplicate && duplicate.id !== accountId) throw new Error('IMPORT_ACCOUNT_MISMATCH');
        if (!accountId) return;
        const current = getAccount(this.db, { id: accountId });
        const saved = this.db.prepare('SELECT broker_identity_hash AS hash FROM accounts WHERE id = ?').get(accountId) as { hash: string | null };
        if (saved.hash && saved.hash !== identityHash) throw new Error('MT5_ACCOUNT_MISMATCH');
        if (current.account.source !== 'mt5' && (current.hasHistory || current.account.startingBalanceMinor !== 0)) throw new Error('ACCOUNT_HAS_HISTORY');
        if (info && current.account.source === 'mt5' && (current.account.currency !== info.currency || current.account.type !== info.type)) throw new Error('MT5_ACCOUNT_MISMATCH');
      };
      validateTarget();
      return this.session(input, async (client, initial) => {
        const data = await this.snapshot(client, initial);
        return this.db.transaction(() => {
          // Manual IPC may run while the terminal request is awaiting a response.
          validateTarget(data.info);
          const id = accountId ?? createAccount(this.db, { name, broker, currency: data.info.currency, type: data.info.type, startingBalanceMinor: 0 }).account.id;
          const now = new Date().toISOString();
          this.db.prepare(`UPDATE accounts SET name = ?, broker = ?, source = 'mt5', currency = ?, type = ?,
            broker_login = ?, broker_server = ?, broker_identity_hash = ?, updated_at = ? WHERE id = ?`)
            .run(name, broker, data.info.currency, data.info.type, login, server, identityHash, now, id);
          this.db.prepare(`INSERT INTO broker_credentials(account_id,encrypted_data,updated_at) VALUES (?,?,?)
            ON CONFLICT(account_id) DO UPDATE SET encrypted_data=excluded.encrypted_data, updated_at=excluded.updated_at`).run(id, encrypted, now);
          this.saveSnapshot(id, data);
          for (const [token, preview] of this.previews) if (preview.accountId === id) this.previews.delete(token);
          return getAccount(this.db, { id });
        })();
      });
  }
  private saveSnapshot(id: string, data: Awaited<ReturnType<BrokerService['snapshot']>>) {
    const counts = syncBrokerTrades(this.db, id, data.positions, data.mapping.trades, data.deals);
    const warnings = [...new Set([...data.mapping.warnings, ...counts.warnings])];
    importBrokerCash(this.db, id, data.deals);
    const now = new Date().toISOString();
    this.db.prepare(`UPDATE accounts SET broker_balance_minor=?, broker_equity_minor=?, broker_positions_json=?,
      last_synced_at=?,sync_status='synced',sync_error=NULL,sync_warnings_json=?,updated_at=? WHERE id=?`)
      .run(data.info.balanceMinor, data.info.equityMinor, JSON.stringify(data.positions), now, JSON.stringify(warnings), now, id);
    return { ...counts, warnings };
  }
  sync(request: unknown): Promise<SyncReport> {
    const id = text(object(request, ['id']).id);
    return this.exclusive(async () => {
      const account = getAccount(this.db, { id }).account;
      if (account.source !== 'mt5') throw new Error('CREDENTIALS_UNAVAILABLE');
      this.db.prepare("UPDATE accounts SET sync_status='syncing',sync_error=NULL WHERE id=?").run(id);
      try {
        const row = this.db.prepare('SELECT encrypted_data AS data FROM broker_credentials WHERE account_id = ?').get(id) as { data: Buffer } | undefined;
        if (!row) throw new Error('CREDENTIALS_UNAVAILABLE');
        const input = credentials(object(JSON.parse(unseal(this.dependencies.cipher, row.data)), credentialFields, cloudFields));
        return await this.session(input, async (client, initial) => {
          if (initial.currency !== account.currency || initial.type !== account.type) throw new Error('MT5_ACCOUNT_MISMATCH');
          const data = await this.snapshot(client, initial);
          return this.db.transaction(() => {
            const counts = this.saveSnapshot(id, data);
            return { details: getAccount(this.db, { id }), ...counts };
          })();
        });
      } catch (error) {
        if (!this.stopped) this.db.prepare("UPDATE accounts SET sync_status='error',sync_error=? WHERE id=?").run(errorCode(error), id);
        throw error;
      } finally { this.nextAttempt.set(id, Date.now() + Math.max(1, account.syncIntervalMinutes) * 60000); }
    });
  }
  disconnect(request: unknown): Promise<AccountDetails> {
    const id = text(object(request, ['id']).id);
    return this.exclusive(async () => this.db.transaction(() => {
      getAccount(this.db, { id });
      this.db.prepare('DELETE FROM broker_credentials WHERE account_id=?').run(id);
      this.db.prepare("UPDATE accounts SET sync_status='disconnected',sync_error=NULL,sync_interval_minutes=0 WHERE id=?").run(id);
      return getAccount(this.db, { id });
    })());
  }
  interval(request: unknown): Promise<AccountDetails> {
    const row = object(request, ['id','minutes']);
    const id = text(row.id);
    if (!Number.isInteger(row.minutes) || (row.minutes as number) < 0 || (row.minutes as number) > 1440) throw new Error('VALIDATION_ERROR');
    return this.exclusive(async () => {
      const account = getAccount(this.db, { id }).account;
      if (!account.hasCredentials || account.source !== 'mt5') throw new Error('CREDENTIALS_UNAVAILABLE');
      this.db.prepare('UPDATE accounts SET sync_interval_minutes=? WHERE id=?').run(row.minutes, id);
      this.nextAttempt.set(id, Date.now() + (row.minutes as number) * 60000);
      return getAccount(this.db, { id });
    });
  }
  importPreview(request: unknown): Promise<ImportPreview | null> {
    const row = object(request, ['id','utcOffsetMinutes']);
    const id = text(row.id);
    if (!Number.isInteger(row.utcOffsetMinutes) || Math.abs(row.utcOffsetMinutes as number) > 840) throw new Error('VALIDATION_ERROR');
    return this.exclusive(async () => {
      const account = getAccount(this.db, { id }).account;
      const file = await this.dependencies.pickStatement();
      this.assertRunning();
      if (!file) return null;
      if (Buffer.byteLength(file.content) > 10 * 1024 * 1024) throw new Error('IMPORT_TOO_LARGE');
      let mapping: MappingResult;
      try { mapping = parseStatement(file.content, file.format, row.utcOffsetMinutes as number); }
      catch { throw new Error('IMPORT_INVALID'); }
      if (!mapping.trades.length) throw new Error('IMPORT_EMPTY');
      if (mapping.trades.length > 50000) throw new Error('IMPORT_TOO_LARGE');
      if ((mapping.sourceCurrency && mapping.sourceCurrency !== account.currency) || (mapping.sourceAccount && account.brokerLogin && mapping.sourceAccount !== account.brokerLogin)) throw new Error('IMPORT_ACCOUNT_MISMATCH');
      if (account.source === 'mt5' && mapping.trades.some(trade => trade.ticketKind === 'order')) throw new Error('IMPORT_ACCOUNT_MISMATCH');
      const { fresh, duplicates } = filterImportedTrades(this.db, id, mapping.trades);
      for (const [token, preview] of this.previews) if (preview.expires < Date.now()) this.previews.delete(token);
      // Only one outstanding preview per account; confirmation always rechecks duplicates.
      for (const [token, preview] of this.previews) if (preview.accountId === id) this.previews.delete(token);
      const token = randomUUID();
      this.previews.set(token, { accountId: id, currency: account.currency, mapping, expires: Date.now() + 600000 });
      return { token, fileName: file.fileName, trades: fresh.slice(0, 20), total: fresh.length, duplicates, warnings: mapping.warnings, currency: account.currency };
    });
  }
  importConfirm(request: unknown): Promise<SyncReport> {
    const row = object(request, ['id','token']);
    const id = text(row.id), token = text(row.token);
    return this.exclusive(async () => {
      const preview = this.previews.get(token);
      if (!preview || preview.accountId !== id || preview.expires < Date.now()) throw new Error('IMPORT_EXPIRED');
      const account = getAccount(this.db, { id }).account;
      if (account.currency !== preview.currency) throw new Error('IMPORT_ACCOUNT_MISMATCH');
      if (preview.mapping.sourceAccount && account.brokerLogin && preview.mapping.sourceAccount !== account.brokerLogin) throw new Error('IMPORT_ACCOUNT_MISMATCH');
      if (account.source === 'mt5' && preview.mapping.trades.some(trade => trade.ticketKind === 'order')) throw new Error('IMPORT_ACCOUNT_MISMATCH');
      const result = this.db.transaction(() => {
        const counts = insertImportedTrades(this.db, id, preview.mapping.trades, 'import');
        markBrokerLimitWarnings(this.db, id);
        if (account.source === 'manual' && counts.added) this.db.prepare("UPDATE accounts SET source='import' WHERE id=?").run(id);
        return { details: getAccount(this.db, { id }), ...counts, warnings: preview.mapping.warnings };
      })();
      this.previews.delete(token);
      return result;
    });
  }
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.stopped || this.busy) return;
      const accounts = this.db.prepare(`SELECT id,sync_interval_minutes AS minutes,last_synced_at AS last
        FROM accounts WHERE source='mt5' AND sync_interval_minutes>0 AND EXISTS(SELECT 1 FROM broker_credentials WHERE account_id=accounts.id)`).all() as { id: string; minutes: number; last: string | null }[];
      const due = accounts.find(account => (this.nextAttempt.get(account.id) ?? (account.last ? Date.parse(account.last) + account.minutes * 60000 : 0)) <= Date.now());
      if (due) void this.result(() => this.sync({ id: due.id }));
    }, 15000);
    this.timer.unref();
  }
  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.active?.close(); this.previews.clear();
    this.provisioning?.close();
  }
}
