import type Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { exchangeErrorCodes, type ExchangeConnectRequest, type ExchangeConnection, type ExchangeCredentials, type ExchangeDetails, type ExchangeErrorCode, type ExchangeExecution, type ExchangeResult, type ExchangeSnapshot } from '../shared/exchanges.js';
import { object, seal, text, unseal, type CredentialCipher } from './broker-security.js';
import { ReadOnlyExchangeClient, type ExchangeClient, type ExchangeFetchResult } from './exchange-client.js';

export function exchangeError(error: unknown): ExchangeErrorCode {
  const code = error instanceof Error ? error.message : '';
  return (exchangeErrorCodes as readonly string[]).includes(code) ? code as ExchangeErrorCode : 'EXCHANGE_SYNC_FAILED';
}
export function exchangeCredentials(request: unknown): ExchangeCredentials {
  const input = object(request, ['provider', 'region', 'apiKey', 'apiSecret']);
  if (input.provider !== 'binance' && input.provider !== 'bybit') throw new Error('VALIDATION_ERROR');
  if (input.region !== 'global' && input.region !== 'kazakhstan') throw new Error('VALIDATION_ERROR');
  if (input.provider === 'binance' && input.region !== 'global') throw new Error('VALIDATION_ERROR');
  const apiKey = text(input.apiKey, 512), apiSecret = text(input.apiSecret, 512);
  if (![apiKey, apiSecret].every(value => /^[A-Za-z0-9+/=_-]{8,512}$/.test(value))) throw new Error('VALIDATION_ERROR');
  return { provider: input.provider, region: input.region, apiKey, apiSecret };
}
export function exchangeConnectInput(request: unknown): ExchangeConnectRequest {
  const input = object(request, ['provider', 'region', 'apiKey', 'apiSecret', 'name', 'symbols', 'categories', 'historyDays'], ['id']);
  const credentials = exchangeCredentials({ provider: input.provider, region: input.region, apiKey: input.apiKey, apiSecret: input.apiSecret });
  if (!Array.isArray(input.symbols) || input.symbols.length > 10 || input.symbols.some(value => typeof value !== 'string' || !/^[A-Z0-9]{3,30}$/.test(value))) throw new Error('VALIDATION_ERROR');
  if (!Array.isArray(input.categories) || input.categories.length < 1 || input.categories.length > 3 || input.categories.some(value => !['spot', 'linear', 'inverse'].includes(value))) throw new Error('VALIDATION_ERROR');
  if (typeof input.historyDays !== 'number' || !Number.isInteger(input.historyDays) || input.historyDays < 1 || input.historyDays > 90) throw new Error('VALIDATION_ERROR');
  if (credentials.provider === 'binance' && (!input.symbols.length || input.categories.some(value => value !== 'spot' && value !== 'linear'))) throw new Error('VALIDATION_ERROR');
  return { ...credentials, ...(input.id === undefined ? {} : { id: text(input.id) }), name: text(input.name), symbols: [...new Set(input.symbols)], categories: [...new Set(input.categories)], historyDays: input.historyDays };
}
interface ConnectionRow {
  id: string; name: string; provider: ExchangeCredentials['provider']; region: ExchangeCredentials['region']; identityHash: string;
  credentials: Buffer | null; symbols: string; categories: string; historyDays: number; snapshot: string;
  syncStatus: ExchangeConnection['syncStatus']; syncError: ExchangeErrorCode | null; lastSyncedAt: string | null; createdAt: string;
}
const columns = `id,name,provider,region,identity_hash AS identityHash,credentials,symbols_json AS symbols,categories_json AS categories,
  history_days AS historyDays,snapshot_json AS snapshot,sync_status AS syncStatus,sync_error AS syncError,last_synced_at AS lastSyncedAt,created_at AS createdAt`;
const identityHash = (input: ExchangeCredentials, identity: string) => createHash('sha256').update(`${input.provider}:${input.region}:${identity}`).digest('hex');
function publicSnapshot(data: ExchangeFetchResult, previous?: ExchangeSnapshot): ExchangeSnapshot {
  return { ...(!data.futures && previous?.futuresError ? { futuresError: previous.futuresError } : {}), ...(data.futures ? { futures: data.futures } : {}), balances: data.balances, positions: data.positions, totalEquityUsd: data.totalEquityUsd, totalWalletBalanceUsd: data.totalWalletBalanceUsd, warnings: data.warnings, historyFrom: data.historyFrom, historyTo: data.historyTo };
}

export class ExchangeService {
  private readonly busy = new Set<string>();
  private stopped = false;
  constructor(private readonly db: Database.Database, private readonly cipher: CredentialCipher, private readonly client: ExchangeClient = new ReadOnlyExchangeClient(), private readonly now: () => number = Date.now) {
    db.prepare("UPDATE exchange_connections SET sync_status='error', sync_error='EXCHANGE_SYNC_FAILED' WHERE sync_status='syncing'").run();
  }
  async result<T>(operation: () => T | Promise<T>): Promise<ExchangeResult<T>> {
    try { return { ok: true, data: await operation() }; } catch (error) { return { ok: false, error: { code: exchangeError(error) } }; }
  }
  private read(id: string): ConnectionRow {
    const result = this.db.prepare(`SELECT ${columns} FROM exchange_connections WHERE id=?`).get(id) as ConnectionRow | undefined;
    if (!result) throw new Error('EXCHANGE_NOT_FOUND');
    return result;
  }
  private publicConnection(item: ConnectionRow): ExchangeConnection {
    const snapshot = JSON.parse(item.snapshot) as ExchangeSnapshot;
    return { id: item.id, name: item.name, provider: item.provider, region: item.region, symbols: JSON.parse(item.symbols), categories: JSON.parse(item.categories), historyDays: item.historyDays, hasCredentials: Boolean(item.credentials), syncStatus: item.syncStatus, syncError: item.syncError, lastSyncedAt: item.lastSyncedAt, createdAt: item.createdAt, ...snapshot, positions: snapshot.positions ?? null, executionCount: (this.db.prepare('SELECT count(*) AS count FROM exchange_executions WHERE connection_id=?').get(item.id) as { count: number }).count };
  }
  list(): ExchangeConnection[] { return (this.db.prepare(`SELECT ${columns} FROM exchange_connections ORDER BY created_at,id`).all() as ConnectionRow[]).map(item => this.publicConnection(item)); }
  get(request: unknown): ExchangeDetails {
    const input = object(request, ['id'], ['offset', 'limit']), id = text(input.id);
    const offset = input.offset ?? 0, limit = input.limit ?? 100;
    if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 || typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error('VALIDATION_ERROR');
    const connection = this.publicConnection(this.read(id));
    const executions = (this.db.prepare('SELECT payload_json AS payload FROM exchange_executions WHERE connection_id=? ORDER BY occurred_at DESC,category,symbol,external_id LIMIT ? OFFSET ?').all(id, limit, offset) as { payload: string }[]).map(item => JSON.parse(item.payload) as ExchangeExecution);
    return { connection, executions, totalExecutions: connection.executionCount, offset, limit };
  }
  async test(request: unknown) {
    const input = object(request, ['provider', 'region', 'apiKey', 'apiSecret'], ['categories']);
    const credentials = exchangeCredentials({ provider: input.provider, region: input.region, apiKey: input.apiKey, apiSecret: input.apiSecret });
    const categories = input.categories ?? ['spot'];
    if (!Array.isArray(categories) || !categories.length || categories.length > 3 || categories.some(value => !['spot', 'linear', ...(credentials.provider === 'bybit' ? ['inverse'] : [])].includes(value))) throw new Error('VALIDATION_ERROR');
    return this.client.test(credentials, categories);
  }
  async enableFutures(request: unknown): Promise<ExchangeDetails> {
    const id = text(object(request, ['id']).id);
    if (this.busy.has(id)) throw new Error('EXCHANGE_BUSY');
    const connection = this.read(id);
    if (connection.provider !== 'binance') throw new Error('VALIDATION_ERROR');
    try {
      if (!connection.credentials) throw new Error('CREDENTIALS_UNAVAILABLE');
      const credentials = exchangeCredentials(JSON.parse(unseal(this.cipher, connection.credentials)));
      // Commit the scope only after a successful read and identity check.
      return await this.connect({ ...credentials, id, name: connection.name, symbols: JSON.parse(connection.symbols),
        categories: [...new Set([...JSON.parse(connection.categories), 'linear'])], historyDays: connection.historyDays });
    } catch (error) {
      const code = exchangeError(error);
      if (!this.stopped && this.db.open && code !== 'EXCHANGE_BUSY') {
        const snapshot = JSON.parse(this.read(id).snapshot) as ExchangeSnapshot;
        this.db.prepare('UPDATE exchange_connections SET snapshot_json=? WHERE id=?').run(JSON.stringify({ ...snapshot, futuresError: code }), id);
      }
      // eslint-disable-next-line preserve-caught-error
      throw new Error(code);
    }
  }
  private persistExecutions(id: string, data: ExchangeFetchResult): void {
    const insert = this.db.prepare(`INSERT INTO exchange_executions(connection_id,category,symbol,external_id,occurred_at,payload_json) VALUES(?,?,?,?,?,?)
      ON CONFLICT(connection_id,category,symbol,external_id) DO UPDATE SET occurred_at=excluded.occurred_at,payload_json=excluded.payload_json`);
    for (const execution of data.executions) insert.run(id, execution.category, execution.symbol, execution.externalId, execution.occurredAt, JSON.stringify(execution));
    const income = this.db.prepare('INSERT INTO exchange_income(connection_id,income_type,external_id,occurred_at,payload_json) VALUES(?,?,?,?,?) ON CONFLICT(connection_id,income_type,external_id) DO UPDATE SET occurred_at=excluded.occurred_at,payload_json=excluded.payload_json');
    for (const item of data.futures?.income ?? []) income.run(id,item.type,item.externalId,item.occurredAt,JSON.stringify(item));
  }
  async connect(request: unknown): Promise<ExchangeDetails> {
    const input = exchangeConnectInput(request);
    const id = input.id ?? randomUUID();
    if (this.busy.has(id)) throw new Error('EXCHANGE_BUSY');
    const existing = input.id ? this.read(id) : null;
    if (existing && (existing.provider !== input.provider || existing.region !== input.region)) throw new Error('EXCHANGE_ACCOUNT_MISMATCH');
    const sealed = seal(this.cipher, JSON.stringify({ provider: input.provider, region: input.region, apiKey: input.apiKey, apiSecret: input.apiSecret }));
    this.busy.add(id);
    try {
      const to = this.now(), from = to - input.historyDays * 86_400_000 + 1;
      const data = await this.client.snapshot(input, from, to);
      if (this.stopped) throw new Error('EXCHANGE_SYNC_FAILED');
      const hash = identityHash(input, data.accountIdentity);
      if (existing && existing.identityHash !== hash) throw new Error('EXCHANGE_ACCOUNT_MISMATCH');
      const duplicate = this.db.prepare('SELECT id FROM exchange_connections WHERE identity_hash=? AND id<>?').get(hash, id);
      if (duplicate) throw new Error('EXCHANGE_DUPLICATE');
      const time = new Date(this.now()).toISOString();
      this.db.transaction(() => {
        if (existing) this.db.prepare(`UPDATE exchange_connections SET name=?,credentials=?,symbols_json=?,categories_json=?,history_days=?,snapshot_json=?,sync_status='connected',sync_error=NULL,last_synced_at=?,updated_at=? WHERE id=?`)
          .run(input.name, sealed, JSON.stringify(input.symbols), JSON.stringify(input.categories), input.historyDays, JSON.stringify(publicSnapshot(data, JSON.parse(existing.snapshot))), time, time, id);
        else this.db.prepare(`INSERT INTO exchange_connections(id,name,provider,region,identity_hash,credentials,symbols_json,categories_json,history_days,snapshot_json,sync_status,last_synced_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,'connected',?,?,?)`)
          .run(id, input.name, input.provider, input.region, hash, sealed, JSON.stringify(input.symbols), JSON.stringify(input.categories), input.historyDays, JSON.stringify(publicSnapshot(data)), time, time, time);
        this.persistExecutions(id, data);
      })();
      return this.get({ id });
    } finally { this.busy.delete(id); }
  }
  async sync(request: unknown): Promise<ExchangeDetails> {
    const id = text(object(request, ['id']).id);
    if (this.busy.has(id)) throw new Error('EXCHANGE_BUSY');
    const connection = this.read(id);
    if (!connection.credentials) throw new Error('CREDENTIALS_UNAVAILABLE');
    const credentials = exchangeCredentials(JSON.parse(unseal(this.cipher, connection.credentials)));
    const input: ExchangeConnectRequest = { ...credentials, name: connection.name, symbols: JSON.parse(connection.symbols), categories: JSON.parse(connection.categories), historyDays: connection.historyDays };
    this.busy.add(id);
    this.db.prepare("UPDATE exchange_connections SET sync_status='syncing',sync_error=NULL WHERE id=?").run(id);
    try {
      const to = this.now(), from = to - input.historyDays * 86_400_000 + 1;
      const data = await this.client.snapshot(input, from, to);
      if (this.stopped) throw new Error('EXCHANGE_SYNC_FAILED');
      if (identityHash(input, data.accountIdentity) !== connection.identityHash) throw new Error('EXCHANGE_ACCOUNT_MISMATCH');
      const time = new Date(this.now()).toISOString();
      this.db.transaction(() => {
        this.persistExecutions(id, data);
        this.db.prepare("UPDATE exchange_connections SET snapshot_json=?,last_synced_at=?,sync_status='connected',sync_error=NULL,updated_at=? WHERE id=?").run(JSON.stringify(publicSnapshot(data, JSON.parse(connection.snapshot))), time, time, id);
      })();
      return this.get({ id });
    } catch (error) {
      if (!this.stopped && this.db.open) this.db.prepare("UPDATE exchange_connections SET sync_status='error',sync_error=? WHERE id=?").run(exchangeError(error), id);
      // Upstream exceptions may contain signed URLs or credential-bearing request objects.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(exchangeError(error));
    } finally { this.busy.delete(id); }
  }
  disconnect(request: unknown): ExchangeDetails {
    const id = text(object(request, ['id']).id);
    if (this.busy.has(id)) throw new Error('EXCHANGE_BUSY');
    this.read(id);
    this.db.prepare("UPDATE exchange_connections SET credentials=NULL,sync_status='disconnected',sync_error=NULL,updated_at=? WHERE id=?").run(new Date(this.now()).toISOString(), id);
    return this.get({ id });
  }
  delete(request: unknown): { id: string } {
    const id = text(object(request, ['id']).id);
    if (this.busy.has(id)) throw new Error('EXCHANGE_BUSY');
    this.read(id); this.db.prepare('DELETE FROM exchange_connections WHERE id=?').run(id);
    return { id };
  }
  stop(): void { this.stopped = true; this.client.close?.(); }
}
