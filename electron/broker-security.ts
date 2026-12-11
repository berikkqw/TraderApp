import type { BrokerCredentials, BrokerErrorCode } from '../shared/mt5.js';
import { brokerErrorCodes } from '../shared/mt5.js';

export interface CredentialCipher {
  available(): boolean;
  encrypt(value: string): Buffer;
  decrypt(value: Buffer): string;
}

export function seal(cipher: CredentialCipher, value: string): Buffer {
  if (!cipher.available()) throw new Error('ENCRYPTION_UNAVAILABLE');
  try { return cipher.encrypt(value); } catch { throw new Error('ENCRYPTION_UNAVAILABLE'); }
}
export function unseal(cipher: CredentialCipher, value: Buffer): string {
  if (!cipher.available()) throw new Error('ENCRYPTION_UNAVAILABLE');
  try { return cipher.decrypt(value); } catch { throw new Error('CREDENTIALS_UNAVAILABLE'); }
}

export function object(request: unknown, required: string[], optional: string[] = []): Record<string, unknown> {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('VALIDATION_ERROR');
  const result = request as Record<string, unknown>;
  if (required.some(key => !Object.hasOwn(result, key)) || Object.keys(result).some(key => !required.includes(key) && !optional.includes(key))) throw new Error('VALIDATION_ERROR');
  return result;
}
export function text(value: unknown, limit = 100): string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\0\r\n]/.test(value)) throw new Error('VALIDATION_ERROR');
  return value.trim();
}
export function credentials(row: Record<string, unknown>): BrokerCredentials {
  const login = text(row.login, 20);
  if (!/^[1-9]\d{0,19}$/.test(login) || BigInt(login) > 18446744073709551615n) throw new Error('VALIDATION_ERROR');
  const server = text(row.server, 200);
  if (row.provider === 'metaapi') {
    const token = text(row.token, 16000), cloudAccountId = text(row.cloudAccountId, 100), region = text(row.region, 40);
    if (!/^[a-zA-Z0-9-]+$/.test(cloudAccountId) || !/^[a-z]+(?:-[a-z]+)*$/.test(region)) throw new Error('VALIDATION_ERROR');
    return { login, server, password: '', terminalPath: '', provider: 'metaapi', token, cloudAccountId, region };
  }
  if (row.provider !== undefined && row.provider !== 'local') throw new Error('VALIDATION_ERROR');
  if (typeof row.password !== 'string' || row.password.length < 1 || row.password.length > 1024 || /[\0\r\n]/.test(row.password)) throw new Error('VALIDATION_ERROR');
  if (typeof row.terminalPath !== 'string' || row.terminalPath.length > 2048 || /[\0\r\n]/.test(row.terminalPath)) throw new Error('VALIDATION_ERROR');
  const terminalPath = row.terminalPath.trim();
  if (terminalPath && (!/^(?:[A-Za-z]:[\\/]|\\\\)/.test(terminalPath) || !/[\\/]terminal64\.exe$/i.test(terminalPath))) throw new Error('MT5_TERMINAL_MISSING');
  return { login, server, password: row.password, terminalPath };
}
/** Never pass raw Python, filesystem, SQLite, or encryption errors to IPC/logs. */
export function errorCode(error: unknown): BrokerErrorCode {
  const code = error instanceof Error ? error.message : '';
  return (brokerErrorCodes as readonly string[]).includes(code) ? code as BrokerErrorCode : 'SYNC_FAILED';
}
