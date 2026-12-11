import { createHash, createPublicKey, verify } from 'node:crypto';
import type { LicenseStatus } from '../shared/license.js';

export const LICENSE_PRODUCT = 'com.traderapp.desktop';
export interface LicenseClaims {
  version: 1; product: string; id: string; device: string; holder: string;
  issuedAt: number; expiresAt: number | null;
}
const tolerance = 5 * 60_000;
export function deviceCode(machineId: string): string {
  if (!machineId.trim()) throw new Error('DEVICE_UNAVAILABLE');
  return createHash('sha256').update(`${LICENSE_PRODUCT}:device:v1:${machineId.trim().toLowerCase()}`).digest('hex');
}
export function verifyLicense(token: string, publicKey: string, device: string, now: number, lastSeen = 0): LicenseStatus {
  const base = { mode: 'licensed' as const, device };
  try {
    const key = createPublicKey(publicKey);
    if (key.asymmetricKeyType !== 'ed25519') return { ...base, state: 'configuration' };
    if (typeof token !== 'string' || token.length > 8192) return { ...base, state: 'invalid' };
    const parts = token.trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'TA1' || !parts.slice(1).every(p => /^[A-Za-z0-9_-]+$/.test(p))) return { ...base, state: 'invalid' };
    const payload = Buffer.from(parts[1], 'base64url');
    const signature = Buffer.from(parts[2], 'base64url');
    if (payload.toString('base64url') !== parts[1] || signature.toString('base64url') !== parts[2] || signature.length !== 64
      || !verify(null, Buffer.from(`TA1.${parts[1]}`), key, signature)) return { ...base, state: 'invalid' };
    const c = JSON.parse(payload.toString('utf8')) as LicenseClaims;
    if (!c || c.version !== 1 || c.product !== LICENSE_PRODUCT || c.device !== device || !/^[a-f0-9]{64}$/.test(c.device)
      || typeof c.id !== 'string' || !/^[a-f0-9-]{36}$/.test(c.id)
      || typeof c.holder !== 'string' || !c.holder.trim() || c.holder.length > 100
      || !Number.isSafeInteger(c.issuedAt) || c.issuedAt < 0
      || !(c.expiresAt === null || (Number.isSafeInteger(c.expiresAt) && c.expiresAt > c.issuedAt))) return { ...base, state: 'invalid' };
    if (!Number.isFinite(now) || !Number.isFinite(lastSeen) || now + tolerance < Math.max(lastSeen, c.issuedAt)) return { ...base, state: 'clock' };
    if (c.expiresAt !== null && now >= c.expiresAt) return { ...base, state: 'expired', holder: c.holder, expiresAt: c.expiresAt };
    return { ...base, state: 'active', holder: c.holder, expiresAt: c.expiresAt };
  } catch { return { ...base, state: 'invalid' }; }
}
