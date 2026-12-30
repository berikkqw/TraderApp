import { spawn, type ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { brokerErrorCodes, type BridgeContract } from '../shared/mt5.js';
import { unpackedResourcePath } from './packaged-path.js';

export interface Mt5Client {
  request<C extends keyof BridgeContract>(command: C, params: BridgeContract[C]['request']): Promise<BridgeContract[C]['response']>;
  close(): void;
}

const startupTimeoutMs = 10_000;
const requestTimeoutMs = 45_000;
const maxResponseBytes = 16 * 1024 * 1024;
const maxRequestBytes = 64 * 1024;
const commands = new Set<keyof BridgeContract>(['connect', 'account_info', 'positions', 'history_deals', 'disconnect', 'rates']);
const knownErrors = new Set<string>(brokerErrorCodes);
const bridgePath = unpackedResourcePath(fileURLToPath(new URL('./mt5-bridge/bridge.py', import.meta.url)));

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(value) && BigInt(value) <= 18_446_744_073_709_551_615n;
}
function numberFields(row: Record<string, unknown>, fields: readonly string[], integers = false): boolean {
  return fields.every((field) => typeof row[field] === 'number' && (integers ? Number.isSafeInteger(row[field]) && row[field] >= 0 : Number.isFinite(row[field])));
}
function stringField(row: Record<string, unknown>, field: string, limit: number): boolean {
  return typeof row[field] === 'string' && row[field].length <= limit;
}
function validResult(command: keyof BridgeContract, result: unknown): boolean {
  if (command === 'disconnect') return result === null;
  if (command === 'rates') {
    return record(result) && stringField(result, 'symbol', 64) && Array.isArray(result.rows) && result.rows.length <= 5000
      && result.rows.every((row) => record(row) && numberFields(row, ['time', 'open', 'high', 'low', 'close', 'volume']));
  }
  if (command === 'connect' || command === 'account_info') {
    return record(result) && identifier(result.login) && result.login !== '0'
      && stringField(result, 'server', 200) && stringField(result, 'currency', 16)
      && numberFields(result, ['trade_mode'], true) && numberFields(result, ['balance', 'equity'])
      && (result.trade_allowed === undefined || typeof result.trade_allowed === 'boolean');
  }
  if (!Array.isArray(result)) return false;
  return result.every((row) => {
    if (!record(row) || !identifier(row.ticket) || row.ticket === '0' || !stringField(row, 'symbol', 100)
        || !numberFields(row, ['time', 'time_msc', 'type'], true)) return false;
    return command === 'positions'
      ? identifier(row.identifier) && numberFields(row, ['volume', 'price_open', 'price_current', 'sl', 'tp', 'profit', 'swap'])
      : identifier(row.order) && identifier(row.position_id) && numberFields(row, ['entry'], true)
        && numberFields(row, ['volume', 'price', 'commission', 'swap', 'profit', 'fee']) && stringField(row, 'comment', 4096);
  });
}

type Pending = {
  command: keyof BridgeContract;
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
  identity?: { login: string; server: string };
};

function start(executable: string, prefix: string[]): Promise<Mt5Client> {
  return new Promise((resolve, reject) => {
    let child: ChildProcess;
    try {
      // cwd outside the install folder, so a running bridge never blocks an app update.
      child = spawn(executable, [...prefix, '-u', '-X', 'utf8', bridgePath], {
        shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], cwd: tmpdir(),
      });
    } catch {
      reject(new Error('MT5_PYTHON_MISSING'));
      return;
    }
    let ready = false;
    let closed = false;
    let buffer: Buffer = Buffer.alloc(0);
    let sequence = 0;
    let identity: { login: string; server: string } | undefined;
    const pending = new Map<string, Pending>();
    const startupTimer = setTimeout(() => fail('MT5_TIMEOUT'), startupTimeoutMs);

    function fail(code: string): void {
      if (closed) return;
      closed = true;
      clearTimeout(startupTimer);
      buffer = Buffer.alloc(0);
      identity = undefined;
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error(code));
      }
      pending.clear();
      if (!ready) reject(new Error(code));
      child.stdin?.destroy();
      child.stdout?.destroy();
      child.kill();
    }

    const client: Mt5Client = {
      request<C extends keyof BridgeContract>(command: C, params: BridgeContract[C]['request']): Promise<BridgeContract[C]['response']> {
        if (closed) return Promise.reject(new Error('MT5_NOT_CONNECTED'));
        if (!commands.has(command)) return Promise.reject(new Error('VALIDATION_ERROR'));
        if (pending.size >= 32) return Promise.reject(new Error('BROKER_BUSY'));
        const id = String(++sequence);
        let encoded: string;
        try {
          encoded = JSON.stringify({ id, command, params: params ?? null }) + '\n';
          if (Buffer.byteLength(encoded, 'utf8') > maxRequestBytes) return Promise.reject(new Error('VALIDATION_ERROR'));
        } catch {
          return Promise.reject(new Error('VALIDATION_ERROR'));
        }
        return new Promise<BridgeContract[C]['response']>((resolveRequest, rejectRequest) => {
          const timer = setTimeout(() => fail('MT5_TIMEOUT'), requestTimeoutMs);
          const rawParams: unknown = params;
          const expectedIdentity = command === 'connect' && record(rawParams) && typeof rawParams.login === 'string' && typeof rawParams.server === 'string'
            ? { login: rawParams.login, server: rawParams.server.trim() } : undefined;
          pending.set(id, {
            command, timer, identity: expectedIdentity,
            resolve: (value) => resolveRequest(value as BridgeContract[C]['response']), reject: rejectRequest,
          });
          try {
            child.stdin!.write(encoded, 'utf8', (error) => { if (error) fail('MT5_BRIDGE_ERROR'); });
          } catch {
            fail('MT5_BRIDGE_ERROR');
          }
        });
      },
      close() { fail('MT5_NOT_CONNECTED'); },
    };

    function onLine(line: Buffer): void {
      let message: unknown;
      try { message = JSON.parse(line.toString('utf8')); } catch { fail('MT5_BRIDGE_ERROR'); return; }
      if (!record(message)) { fail('MT5_BRIDGE_ERROR'); return; }
      if (!ready) {
        if (message.ready === true && message.protocol === 1) {
          ready = true;
          clearTimeout(startupTimer);
          resolve(client);
        } else {
          fail(message.ready === false && typeof message.error === 'string' && knownErrors.has(message.error) ? message.error : 'MT5_BRIDGE_ERROR');
        }
        return;
      }
      if (typeof message.id !== 'string' || typeof message.ok !== 'boolean') { fail('MT5_BRIDGE_ERROR'); return; }
      const entry = pending.get(message.id);
      if (!entry) { fail('MT5_BRIDGE_ERROR'); return; }
      if (message.ok && !validResult(entry.command, message.result)) { fail('MT5_BRIDGE_ERROR'); return; }
      if (message.ok && (entry.command === 'connect' || entry.command === 'account_info')) {
        const expected = entry.command === 'connect' ? entry.identity : identity;
        const result = message.result as BridgeContract['account_info']['response'];
        if (!expected || result.login !== expected.login || result.server !== expected.server) { fail('MT5_ACCOUNT_MISMATCH'); return; }
        identity = expected;
      }
      clearTimeout(entry.timer);
      pending.delete(message.id);
      if (!message.ok) {
        if (entry.command === 'connect') identity = undefined;
        entry.reject(new Error(typeof message.error === 'string' && knownErrors.has(message.error) ? message.error : 'MT5_BRIDGE_ERROR'));
      } else {
        if (entry.command === 'disconnect') identity = undefined;
        entry.resolve(message.result);
      }
    }

    child.stdout?.on('data', (chunk: Buffer) => {
      if (closed) return;
      // Bound before concatenation so even a newline-free child cannot grow memory indefinitely.
      if (buffer.length + chunk.length > maxResponseBytes + 1) { fail('MT5_RESPONSE_TOO_LARGE'); return; }
      buffer = Buffer.concat([buffer, chunk]);
      let newline = buffer.indexOf(10);
      while (newline !== -1 && !closed) {
        const line = buffer.subarray(0, newline);
        buffer = buffer.subarray(newline + 1);
        onLine(line);
        newline = buffer.indexOf(10);
      }
    });
    child.on('error', () => fail(ready ? 'MT5_BRIDGE_ERROR' : 'MT5_PYTHON_MISSING'));
    child.on('exit', () => fail(ready ? 'MT5_BRIDGE_ERROR' : 'MT5_PYTHON_MISSING'));
    child.stdin?.on('error', () => fail('MT5_BRIDGE_ERROR'));
    child.stdout?.on('error', () => fail('MT5_BRIDGE_ERROR'));
  });
}

/** Main-process-only factory. The helper process never receives credentials as arguments. */
export async function createMt5Client(): Promise<Mt5Client> {
  if (process.platform !== 'win32') throw new Error('MT5_WINDOWS_ONLY');
  const configured = process.env.TRADERAPP_PYTHON?.trim();
  if (configured) return start(configured, []);
  try {
    return await start('py', ['-3']);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'MT5_PYTHON_MISSING') throw error;
    return start('python', []);
  }
}
