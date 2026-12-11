import { describe, expect, it } from 'vitest';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { deviceCode, LICENSE_PRODUCT, verifyLicense } from './license.js';
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const device = deviceCode('test-computer');
const now = Date.UTC(2026, 9, 25);
function token(overrides = {}, key = privateKey) {
  const payload = Buffer.from(JSON.stringify({ version: 1, product: LICENSE_PRODUCT, id: randomUUID(), device, holder: 'Test owner', issuedAt: now - 1000, expiresAt: now + 1000, ...overrides })).toString('base64url');
  return `TA1.${payload}.${sign(null, Buffer.from(`TA1.${payload}`), key).toString('base64url')}`;
}
describe('signed device licenses', () => {
  it('accepts signed device licenses, including perpetual licenses', () => {
    expect(verifyLicense(token(), pem, device, now).state).toBe('active');
    expect(verifyLicense(token({ expiresAt: null }), pem, device, now).state).toBe('active');
    expect(deviceCode(' TEST-COMPUTER ')).toBe(device);
  });
  it('rejects copied, forged and malformed licenses', () => {
    expect(verifyLicense(token(), pem, deviceCode('other'), now).state).toBe('invalid');
    expect(verifyLicense(token({}, generateKeyPairSync('ed25519').privateKey), pem, device, now).state).toBe('invalid');
    for (const bad of ['', 'TA1.bad.bad', 'x'.repeat(9000), token({ product: 'other' }), token({ expiresAt: 0 }), token({ holder: {} })]) expect(verifyLicense(bad, pem, device, now).state).toBe('invalid');
    const original = token();
    const parts = original.split('.');
    parts[1] = Buffer.from(Buffer.from(parts[1], 'base64url').toString().replace('Test owner', 'Thief')).toString('base64url');
    expect(verifyLicense(parts.join('.'), pem, device, now).state).toBe('invalid');
  });
  it('enforces expiry and detects clock rollback or future issue dates', () => {
    expect(verifyLicense(token(), pem, device, now + 1000).state).toBe('expired');
    expect(verifyLicense(token(), pem, device, now, now + 600_000).state).toBe('clock');
    expect(verifyLicense(token({ issuedAt: now + 600_000, expiresAt: null }), pem, device, now).state).toBe('clock');
  });
});
