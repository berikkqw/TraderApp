import { describe, expect, it, vi } from 'vitest';
import { MetaApiProvisioningClient, nextProvisioningAttempt, type CloudAccountCreate } from './metaapi-provisioning.js';

const remote = { _id: 'cloud-id', login: '12345', server: 'Prop-Demo', region: 'london', version: 5,
  type: 'cloud-g2', state: 'DEPLOYED', connectionStatus: 'CONNECTED' };
const payload: CloudAccountCreate = { name: 'Prop', login: '12345', server: 'Prop-Demo', password: 'investor-secret',
  region: 'london', platform: 'mt5', type: 'cloud-g2', magic: 0 };
const response = (data: unknown, status = 200, headers?: HeadersInit) => new Response(JSON.stringify(data), { status, headers });
const fake = (handler: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>) => vi.fn(handler) as typeof fetch & ReturnType<typeof vi.fn>;

describe('documented MetaApi provisioning protocol', () => {
  it('finds the exact login/server rather than a fuzzy search match and retains identifiers as strings', async () => {
    const fetcher = fake(async () => response({ count: 2, items: [{ ...remote, _id: 'other', login: '123456' }, remote] }));
    const client = new MetaApiProvisioningClient(fetcher);
    expect(await client.find('token', '12345', 'prop-demo')).toMatchObject({ id: 'cloud-id', login: '12345' });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toBe('https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai/users/current/accounts?query=12345&offset=0&limit=1000');
    expect(init).toMatchObject({ method: 'GET', redirect: 'error', headers: { 'auth-token': 'token', 'api-version': '2' } });
  });
  it('rejects ambiguous identical accounts instead of choosing one or creating another', async () => {
    const fetcher = fake(async () => response({ count: 2, items: [remote, { ...remote, _id: 'duplicate' }] }));
    await expect(new MetaApiProvisioningClient(fetcher).find('token', '12345', 'Prop-Demo')).rejects.toThrow('METAAPI_AMBIGUOUS_ACCOUNT');
  });
  it('paginates a complete search and rejects incomplete pages', async () => {
    const items = Array.from({ length: 1000 }, (_, n) => ({ ...remote, _id: `other-${n}`, login: `555${n}` }));
    const fetcher = fake(async url => String(url).includes('offset=0&') ? response({ count: 1001, items }) : response({ count: 1001, items: [remote] }));
    expect(await new MetaApiProvisioningClient(fetcher).find('token', '12345', 'Prop-Demo')).toMatchObject({ id: 'cloud-id' });
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(new MetaApiProvisioningClient(fake(async () => response({ count: 1, items: [] }))).find('token', '12345', 'Prop-Demo')).rejects.toThrow('METAAPI_INVALID_DATA');
  });
  it('sends only the approved create payload and idempotency header', async () => {
    const fetcher = fake(async () => response({ id: 'created-id' }, 201));
    const client = new MetaApiProvisioningClient(fetcher);
    expect(await client.create('token', 'a'.repeat(32), payload)).toEqual({ id: 'created-id' });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toBe('https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai/users/current/accounts');
    expect(init).toMatchObject({ method: 'POST', headers: { 'transaction-id': 'a'.repeat(32) } });
    expect(JSON.parse(init.body)).toEqual(payload);
    expect(new URL(String(url)).pathname).toBe('/users/current/accounts');
  });
  it('reports 202 with a Retry-After time without polling or adding another account', async () => {
    const now = Date.now();
    const fetcher = fake(async () => response({ ignored: true }, 202, { 'Retry-After': '60' }));
    const pending = await new MetaApiProvisioningClient(fetcher).create('token', 'b'.repeat(32), payload);
    expect(pending).toHaveProperty('pendingUntil');
    expect('pendingUntil' in pending && pending.pendingUntil).toBeGreaterThanOrEqual(now + 60_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('supports Retry-After HTTP dates and invalid header fallback', () => {
    const now = Date.parse('2026-10-19T00:00:00Z');
    expect(nextProvisioningAttempt('Mon, 19 Oct 2026 00:05:00 GMT', now)).toBe(now + 300_000);
    expect(nextProvisioningAttempt('invalid', now)).toBe(now + 10_000);
    expect(nextProvisioningAttempt('60', now)).toBe(now + 60_000);
  });
  it.each([[401,'METAAPI_AUTH'],[403,'METAAPI_AUTH'],[429,'METAAPI_RATE_LIMIT'],[503,'METAAPI_NETWORK'],[404,'METAAPI_NOT_READY']] as const)('maps status %s to a safe code', async (status, code) => {
    const client = new MetaApiProvisioningClient(fake(async () => response({ message: 'secret-token' }, status)));
    await expect(client.get('secret-token', 'cloud-id')).rejects.toThrow(code);
  });
  it('maps broker credential rejection without returning upstream messages', async () => {
    const client = new MetaApiProvisioningClient(fake(async () => response({ details: 'E_AUTH', message: 'password secret' }, 400)));
    await expect(client.create('token', 'a'.repeat(32), payload)).rejects.toThrow(/^MT5_AUTH_FAILED$/);
  });
  it('bounds malformed/oversized responses and validates IDs', async () => {
    const client = new MetaApiProvisioningClient(fake(async () => response({ ...remote, _id: '../outside' })));
    await expect(client.get('token', 'cloud-id')).rejects.toThrow('METAAPI_INVALID_DATA');
    const huge = new MetaApiProvisioningClient(fake(async () => response({ message: 'x'.repeat(4 * 1024 * 1024) })));
    await expect(huge.get('token', 'cloud-id')).rejects.toThrow('METAAPI_INVALID_DATA');
  });
  it('closes pending requests and never exposes thrown network details', async () => {
    let signal: AbortSignal | null = null;
    const fetcher = fake(async (_url, init) => { signal = init?.signal ?? null; throw new Error('token-secret'); });
    const client = new MetaApiProvisioningClient(fetcher);
    await expect(client.find('token', '12345', 'Prop-Demo')).rejects.toThrow(/^METAAPI_NETWORK$/);
    client.close();
    expect((signal as unknown as AbortSignal).aborted).toBe(true);
  });
});
