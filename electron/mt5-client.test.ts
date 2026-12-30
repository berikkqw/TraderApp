import { tmpdir } from 'node:os';
import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMt5Client, type Mt5Client } from './mt5-client.js';

const mocks = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }));

const originalPlatform = process.platform;
const credentials = { login: '9007199254740993', server: 'Test-Demo', password: 'test-secret', terminalPath: '' };
const info = { login: credentials.login, server: credentials.server, currency: 'USD', trade_mode: 0, balance: 1000, equity: 1001, trade_allowed: false };
const clients: Mt5Client[] = [];

class FakeChild extends EventEmitter {
  requests: { id: string; command: string; params: unknown }[] = [];
  stdout = new PassThrough();
  stdin = new Writable({ write: (chunk, _encoding, callback) => {
    this.requests.push(JSON.parse(chunk.toString()));
    callback();
  } });
  kill = vi.fn(() => true);
  respond(value: unknown) { this.stdout.write(JSON.stringify(value) + '\n'); }
}
let child: FakeChild;
async function start() {
  const client = await createMt5Client();
  clients.push(client);
  return client;
}
async function connect(client: Mt5Client) {
  const promise = client.request('connect', credentials);
  child.respond({ id: child.requests.at(-1)!.id, ok: true, result: info });
  return promise;
}

beforeEach(() => {
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
  vi.stubEnv('TRADERAPP_PYTHON', '');
  mocks.spawn.mockReset();
  mocks.spawn.mockImplementation(() => {
    child = new FakeChild();
    const created = child;
    queueMicrotask(() => created.respond({ ready: true, protocol: 1 }));
    return child;
  });
});
afterEach(() => {
  for (const client of clients.splice(0)) client.close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
});

describe('MT5 child client', () => {
  it('launches a hidden process without a shell and sends credentials only on stdin', async () => {
    const client = await start();
    expect(await connect(client)).toEqual(info);
    const [executable, args, options] = mocks.spawn.mock.calls[0];
    expect(executable).toBe('py');
    expect(args.slice(0, 2)).toEqual(['-3', '-u']);
    expect(options).toEqual({ shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], cwd: tmpdir() });
    expect(JSON.stringify(mocks.spawn.mock.calls)).not.toContain(credentials.password);
    expect(child.requests[0]).toMatchObject({ command: 'connect', params: credentials });
  });

  it('falls back to python when the Windows launcher is unavailable', async () => {
    mocks.spawn.mockImplementationOnce(() => {
      const missing = new FakeChild();
      queueMicrotask(() => missing.emit('error', new Error('ENOENT with sensitive details')));
      return missing;
    });
    await start();
    expect(mocks.spawn.mock.calls.map(([command]) => command)).toEqual(['py', 'python']);
  });

  it('uses an explicit Python executable as one argument without command parsing', async () => {
    vi.stubEnv('TRADERAPP_PYTHON', 'C:\\Python Runtime\\python.exe');
    await start();
    expect(mocks.spawn.mock.calls[0][0]).toBe('C:\\Python Runtime\\python.exe');
    expect(mocks.spawn.mock.calls[0][1][0]).toBe('-u');
  });

  it('reports a missing interpreter safely when both attempts fail', async () => {
    mocks.spawn.mockImplementation(() => {
      const missing = new FakeChild();
      queueMicrotask(() => missing.emit('error', new Error('private process details')));
      return missing;
    });
    await expect(createMt5Client()).rejects.toThrow(/^MT5_PYTHON_MISSING$/);
    expect(mocks.spawn).toHaveBeenCalledTimes(2);
  });

  it('rejects non-Windows systems before spawning', async () => {
    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });
    await expect(createMt5Client()).rejects.toThrow('MT5_WINDOWS_ONLY');
    expect(mocks.spawn).not.toHaveBeenCalled();
  });

  it('assembles split UTF-8 lines and correlates concurrent responses by request id', async () => {
    const client = await start();
    await connect(client);
    const positions = client.request('positions', undefined);
    const history = client.request('history_deals', { from: '2024-01-01T00:00:00Z', to: '2024-02-01T00:00:00Z' });
    const output = JSON.stringify({ id: child.requests[2].id, ok: true, result: [] }) + '\n'
      + JSON.stringify({ id: child.requests[1].id, ok: true, result: [] }) + '\n';
    child.stdout.write(output.slice(0, 9));
    child.stdout.write(output.slice(9));
    await expect(history).resolves.toEqual([]);
    await expect(positions).resolves.toEqual([]);
  });

  it.each(['MT5_PACKAGE_MISSING', 'MT5_AUTH_FAILED', 'MT5_NOT_CONNECTED', 'MT5_TERMINAL_MISSING'])('returns stable %s error codes without raw diagnostics', async (code) => {
    const client = await start();
    const request = client.request('connect', credentials);
    child.respond({ id: child.requests[0].id, ok: false, error: code, details: credentials.password });
    await expect(request).rejects.toThrow(new RegExp(`^${code}$`));
  });

  it('sanitizes unrecognized child error text', async () => {
    const client = await start();
    const request = client.request('connect', credentials);
    child.respond({ id: child.requests[0].id, ok: false, error: `bad ${credentials.password}` });
    await expect(request).rejects.toThrow(/^MT5_BRIDGE_ERROR$/);
  });

  it('refuses a connected account identity different from the supplied account', async () => {
    const client = await start();
    const request = client.request('connect', credentials);
    child.respond({ id: child.requests[0].id, ok: true, result: { ...info, login: '999' } });
    await expect(request).rejects.toThrow('MT5_ACCOUNT_MISMATCH');
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it('detects an account switch on a later account-info response', async () => {
    const client = await start();
    await connect(client);
    const request = client.request('account_info', undefined);
    child.respond({ id: child.requests[1].id, ok: true, result: { ...info, server: 'Other-Server' } });
    await expect(request).rejects.toThrow('MT5_ACCOUNT_MISMATCH');
  });

  it('rejects numeric ticket IDs instead of accepting JavaScript precision loss', async () => {
    const client = await start();
    await connect(client);
    const request = client.request('positions', undefined);
    child.respond({ id: child.requests[1].id, ok: true, result: [{
      ticket: 9007199254740992, identifier: '9007199254740993', time: 1700000000, time_msc: 1700000000000,
      type: 0, volume: 1, price_open: 1.1, price_current: 1.2, sl: 1, tp: 1.3, profit: 10, swap: 0, symbol: 'EURUSD',
    }] });
    await expect(request).rejects.toThrow('MT5_BRIDGE_ERROR');
  });

  it('times out a hung request and rejects all pending requests while killing the child', async () => {
    vi.useFakeTimers();
    const clientPromise = start();
    await vi.advanceTimersByTimeAsync(0);
    const client = await clientPromise;
    await connect(client);
    const first = expect(client.request('positions', undefined)).rejects.toThrow('MT5_TIMEOUT');
    const second = expect(client.request('account_info', undefined)).rejects.toThrow('MT5_TIMEOUT');
    await vi.advanceTimersByTimeAsync(45_001);
    await Promise.all([first, second]);
    expect(child.kill).toHaveBeenCalledOnce();
    await expect(client.request('positions', undefined)).rejects.toThrow('MT5_NOT_CONNECTED');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('bounds a response without newlines and releases pending promises', async () => {
    const client = await start();
    const request = client.request('connect', credentials);
    child.stdout.write(Buffer.alloc(16 * 1024 * 1024 + 2, 97));
    await expect(request).rejects.toThrow('MT5_RESPONSE_TOO_LARGE');
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it('rejects malformed output and clears all pending requests on process exit', async () => {
    const client = await start();
    const request = client.request('connect', credentials);
    child.emit('exit', 1);
    await expect(request).rejects.toThrow('MT5_BRIDGE_ERROR');
    await expect(client.request('account_info', undefined)).rejects.toThrow('MT5_NOT_CONNECTED');
  });

  it('close is idempotent and cancels pending requests', async () => {
    const client = await start();
    const request = client.request('connect', credentials);
    client.close();
    client.close();
    await expect(request).rejects.toThrow('MT5_NOT_CONNECTED');
    expect(child.kill).toHaveBeenCalledOnce();
  });
});
