import { createHash, randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { BrokerConnectRequest, CloudBrokerLoginRequest, CloudGatewayStatus } from '../shared/mt5.js';
import { credentials, object, seal, text, unseal, type CredentialCipher } from './broker-security.js';
import { CloudProvisioningRejected, type CloudAccount, type CloudAccountCreate, type CloudProvisioning } from './metaapi-provisioning.js';

export const brokerIdentity = (login: string, server: string): string => createHash('sha256').update(`${server.trim().toLowerCase()}\0${login}`).digest('hex');
interface Gateway { token: string; region: string }
interface ProvisioningState {
  tokenHash: string; body?: CloudAccountCreate; remoteId?: string; nextAttempt?: number;
}
interface StoredRequest { transaction_id: string; encrypted_data: Buffer }

export function cloudLoginInput(value: unknown): CloudBrokerLoginRequest {
  const row = object(value, ['name','broker','login','server','password','consent'], ['accountId']);
  if (row.consent !== true) throw new Error('METAAPI_CONSENT_REQUIRED');
  const input = credentials({ ...row, terminalPath: '' });
  return { name: text(row.name), broker: text(row.broker), login: input.login, server: input.server, password: input.password,
    consent: true, ...(row.accountId === undefined ? {} : { accountId: text(row.accountId) }) };
}

/** Only encrypted secrets and requests are persisted; status never reveals credentials. */
export class CloudGateway {
  constructor(private readonly db: Database.Database, private readonly cipher: CredentialCipher) {}
  status(): CloudGatewayStatus {
    const row = this.db.prepare('SELECT region FROM broker_cloud_gateway WHERE id=1').get() as { region: string } | undefined;
    return { configured: Boolean(row), region: row?.region ?? null };
  }
  configure(value: unknown): CloudGatewayStatus {
    const row = object(value, ['token','region']), token = text(row.token, 16000), region = text(row.region, 40);
    if (!/^[a-z]+(?:-[a-z]+)*$/.test(region) || /\s/.test(token)) throw new Error('VALIDATION_ERROR');
    const encrypted = seal(this.cipher, JSON.stringify({ token, region }));
    this.db.prepare(`INSERT INTO broker_cloud_gateway(id,region,encrypted_data,updated_at) VALUES(1,?,?,?)
      ON CONFLICT(id) DO UPDATE SET region=excluded.region,encrypted_data=excluded.encrypted_data,updated_at=excluded.updated_at`)
      .run(region, encrypted, new Date().toISOString());
    return this.status();
  }
  clear(): CloudGatewayStatus {
    // Per-account encrypted sync credentials and uncertain transaction receipts stay intact.
    this.db.prepare('DELETE FROM broker_cloud_gateway WHERE id=1').run();
    return this.status();
  }
  private read(): Gateway {
    const row = this.db.prepare('SELECT encrypted_data FROM broker_cloud_gateway WHERE id=1').get() as { encrypted_data: Buffer } | undefined;
    if (!row) throw new Error('METAAPI_SETUP_REQUIRED');
    return JSON.parse(unseal(this.cipher, row.encrypted_data)) as Gateway;
  }
  private store(key: string, transactionId: string, state: ProvisioningState): void {
    this.db.prepare(`INSERT INTO broker_cloud_requests(identity_hash,transaction_id,encrypted_data,updated_at) VALUES(?,?,?,?)
      ON CONFLICT(identity_hash) DO UPDATE SET encrypted_data=excluded.encrypted_data,updated_at=excluded.updated_at`)
      .run(key, transactionId, seal(this.cipher, JSON.stringify(state)), new Date().toISOString());
  }
  async prepare(input: CloudBrokerLoginRequest, client: CloudProvisioning): Promise<BrokerConnectRequest> {
    const gateway = this.read(), key = brokerIdentity(input.login, input.server);
    const tokenHash = createHash('sha256').update(gateway.token).digest('hex');
    const saved = this.db.prepare('SELECT transaction_id,encrypted_data FROM broker_cloud_requests WHERE identity_hash=?').get(key) as StoredRequest | undefined;
    let state = saved ? JSON.parse(unseal(this.cipher, saved.encrypted_data)) as ProvisioningState : undefined;
    let remote: CloudAccount | null = null;
    // A changed token must not silently start another transaction while its predecessor is unresolved.
    if (state && state.tokenHash !== tokenHash) {
      remote = await client.find(gateway.token, input.login, input.server);
      if (!remote) throw new Error('METAAPI_PROVISIONING_PENDING');
    } else if (state?.remoteId) {
      remote = await client.get(gateway.token, state.remoteId);
    } else if (!state) {
      // Search is deliberately completed before creating, so incomplete pages never mean "not found".
      remote = await client.find(gateway.token, input.login, input.server);
    }
    if (!remote) {
      const transactionId = saved?.transaction_id ?? randomBytes(16).toString('hex');
      state ??= { tokenHash, body: { name: input.name, login: input.login, password: input.password,
        server: input.server, region: gateway.region, platform: 'mt5', type: 'cloud-g2', magic: 0 } };
      if (!state.body || state.tokenHash !== tokenHash) throw new Error('METAAPI_PROVISIONING_PENDING');
      if (state.nextAttempt && state.nextAttempt > Date.now()) throw new Error('METAAPI_PROVISIONING_PENDING');
      // Commit before POST. A process crash/timeout can only replay this exact body and transaction id.
      state.nextAttempt = Date.now() + 10_000;
      this.store(key, transactionId, state);
      let result;
      try { result = await client.create(gateway.token, transactionId, state.body); }
      catch (error) {
        if (error instanceof CloudProvisioningRejected
          || (!saved && error instanceof Error && error.message === 'METAAPI_AUTH')) {
          // A rejected transaction did not create a terminal. A corrected explicit login may start again.
          // Authentication failure on a replay is uncertain: keep its original receipt/password.
          this.db.prepare('DELETE FROM broker_cloud_requests WHERE identity_hash=?').run(key);
        }
        throw error;
      }
      if ('pendingUntil' in result) {
        state.nextAttempt = result.pendingUntil; this.store(key, transactionId, state);
        throw new Error('METAAPI_PROVISIONING_PENDING');
      }
      state = { tokenHash, remoteId: result.id };
      // Password is no longer needed after creation; retain the remote id to prevent duplicates.
      this.store(key, transactionId, state);
      remote = await client.get(gateway.token, result.id);
    }
    if (remote.login !== input.login || remote.server.toLowerCase() !== input.server.toLowerCase()) throw new Error('MT5_ACCOUNT_MISMATCH');
    if (remote.version !== 5 || remote.type !== 'cloud-g2') throw new Error('METAAPI_INVALID_DATA');
    if (remote.state !== 'DEPLOYED' || remote.connectionStatus !== 'CONNECTED') throw new Error('METAAPI_NOT_READY');
    return { name: input.name, broker: input.broker, login: input.login, server: input.server, password: '', terminalPath: '',
      provider: 'metaapi', token: gateway.token, cloudAccountId: remote.id, region: remote.region,
      ...(input.accountId ? { accountId: input.accountId } : {}) };
  }
}
