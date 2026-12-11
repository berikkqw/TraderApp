/** Provisioning is confined to cloud login; the trading client remains GET-only.
 * https://metaapi.cloud/docs/provisioning/api/account/createAccount/
 * https://metaapi.cloud/docs/provisioning/api/account/readAccounts/
 */
export interface CloudAccount {
  id: string; login: string; server: string; region: string;
  version: number; type: string; state: string; connectionStatus: string;
}
export interface CloudAccountCreate {
  name: string; login: string; password: string; server: string; region: string;
  platform: 'mt5'; type: 'cloud-g2'; magic: 0;
}
export type CloudCreateResult = { id: string } | { pendingUntil: number };
/** Only a definite HTTP 400 transaction rejection permits a new corrected attempt. */
export class CloudProvisioningRejected extends Error {}
export interface CloudProvisioning {
  find(token: string, login: string, server: string): Promise<CloudAccount | null>;
  get(token: string, accountId: string): Promise<CloudAccount>;
  create(token: string, transactionId: string, body: CloudAccountCreate): Promise<CloudCreateResult>;
  close(): void;
}
const base = 'https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai/users/current/accounts';
const fail = (): never => { throw new Error('METAAPI_INVALID_DATA'); };
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail();
  return value as Record<string, unknown>;
}
function string(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 4096) return fail();
  return value;
}
function cloudId(value: unknown): string {
  const result = string(value);
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(result)) return fail();
  return result;
}
function account(value: unknown): CloudAccount {
  const row = record(value), region = string(row.region);
  if (!/^[a-z]+(?:-[a-z]+)*$/.test(region) || region.length > 40 || !Number.isInteger(row.version)) return fail();
  return { id: cloudId(row._id), login: string(row.login), server: string(row.server), region,
    version: row.version as number, type: string(row.type), state: string(row.state), connectionStatus: string(row.connectionStatus) };
}
/** Retry-After supports delta seconds and HTTP dates. No automatic retry loops. */
export function nextProvisioningAttempt(header: string | null, now = Date.now()): number {
  if (!header) return now + 10_000;
  const time = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header);
  return Number.isSafeInteger(time) && time > now ? time : now + 10_000;
}

export class MetaApiProvisioningClient implements CloudProvisioning {
  private readonly abort = new AbortController();
  constructor(private readonly fetcher: typeof fetch = fetch) {}
  close(): void { this.abort.abort(); }
  private async request(token: string, suffix: string, body?: CloudAccountCreate, transactionId?: string): Promise<Response> {
    try {
      const response = await this.fetcher(`${base}${suffix}`, {
        method: body ? 'POST' : 'GET', redirect: 'error',
        headers: { 'auth-token': token, Accept: 'application/json', 'api-version': '2',
          ...(body ? { 'Content-Type': 'application/json', 'transaction-id': transactionId! } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(45_000)]),
      });
      if (response.status === 401 || response.status === 403) throw new Error('METAAPI_AUTH');
      if (response.status === 429) throw new Error('METAAPI_RATE_LIMIT');
      if (response.status === 400) {
        // Only a fixed error identifier crosses IPC; upstream messages may echo secrets.
        const error = record(await this.json(response));
        throw new CloudProvisioningRejected(error.details === 'E_AUTH' ? 'MT5_AUTH_FAILED' : 'METAAPI_PROVISIONING_FAILED');
      }
      if (response.status === 404) throw new Error('METAAPI_NOT_READY');
      if (!response.ok) throw new Error('METAAPI_NETWORK');
      return response;
    } catch (error) {
      if (error instanceof Error && /^(?:METAAPI_|MT5_AUTH_FAILED$)/.test(error.message)) throw error;
      // eslint-disable-next-line preserve-caught-error
      throw new Error('METAAPI_NETWORK');
    }
  }
  private async json(response: Response): Promise<unknown> {
    const reader = response.body?.getReader();
    if (!reader) return fail();
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      while (true) {
        const next = await reader.read(); if (next.done) break;
        size += next.value.length;
        if (size > 4 * 1024 * 1024) return fail();
        chunks.push(next.value);
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new Error('METAAPI_INVALID_DATA');
    } finally { await reader.cancel().catch(() => undefined); }
  }
  async find(token: string, login: string, server: string): Promise<CloudAccount | null> {
    const found: CloudAccount[] = [], seen = new Set<string>();
    for (let offset = 0; offset < 10_000; offset += 1000) {
      const response = await this.request(token, `?query=${encodeURIComponent(login)}&offset=${offset}&limit=1000`);
      if (response.status !== 200) return fail();
      const page = record(await this.json(response));
      if (!Number.isInteger(page.count) || (page.count as number) < 0 || (page.count as number) > 10_000 || !Array.isArray(page.items)
        || page.items.length > 1000 || offset + page.items.length > (page.count as number)) return fail();
      for (const value of page.items) {
        const row = account(value);
        if (seen.has(row.id)) return fail();
        seen.add(row.id);
        if (row.login === login && row.server.toLowerCase() === server.toLowerCase()) found.push(row);
      }
      if (found.length > 1) throw new Error('METAAPI_AMBIGUOUS_ACCOUNT');
      if (offset + page.items.length === page.count) return found[0] ?? null;
      if (page.items.length < 1000) return fail();
    }
    return fail();
  }
  async get(token: string, accountId: string): Promise<CloudAccount> {
    const response = await this.request(token, `/${cloudId(accountId)}`);
    if (response.status !== 200) return fail();
    const result = account(await this.json(response));
    if (result.id !== accountId) return fail();
    return result;
  }
  async create(token: string, transactionId: string, body: CloudAccountCreate): Promise<CloudCreateResult> {
    if (!/^[a-f0-9]{32}$/.test(transactionId)) throw new Error('VALIDATION_ERROR');
    const response = await this.request(token, '', body, transactionId);
    if (response.status === 202) {
      await response.body?.cancel();
      return { pendingUntil: nextProvisioningAttempt(response.headers.get('Retry-After')) };
    }
    if (response.status !== 201) return fail();
    return { id: cloudId(record(await this.json(response)).id) };
  }
}
