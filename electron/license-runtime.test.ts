import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deviceCode, LICENSE_PRODUCT } from './license.js';
const mocks = vi.hoisted(() => ({ quit: vi.fn(), relaunch: vi.fn(), open: vi.fn(), message: vi.fn(), copy: vi.fn(), available: vi.fn(() => true), registry: vi.fn(() => 'MachineGuid    REG_SZ    11111111-2222-3333-4444-555555555555') }));
vi.mock('electron', () => ({ app: { quit: mocks.quit, relaunch: mocks.relaunch }, clipboard: { writeText: mocks.copy }, dialog: { showOpenDialog: mocks.open, showMessageBox: mocks.message }, safeStorage: { isEncryptionAvailable: mocks.available, encryptString: (v: string) => Buffer.from(v), decryptString: (v: Buffer) => v.toString() } }));
vi.mock('node:child_process', () => ({ execFileSync: mocks.registry }));
import { LicenseRuntime } from './license-runtime.js';
const pair = generateKeyPairSync('ed25519');
const now = Date.UTC(2026, 9, 25);
const code = deviceCode('11111111-2222-3333-4444-555555555555');
function token(expiresAt: number | null = null, device = code) {
  const body = Buffer.from(JSON.stringify({ version: 1, product: LICENSE_PRODUCT, id: randomUUID(), device, holder: 'Owner', issuedAt: now - 1000, expiresAt })).toString('base64url');
  return `TA1.${body}.${sign(null, Buffer.from(`TA1.${body}`), pair.privateKey).toString('base64url')}`;
}
describe('packaged activation boundary', () => {
  let dir: string;
  let service: LicenseRuntime | undefined;
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(now); vi.clearAllMocks();
    mocks.available.mockReturnValue(true);
    mocks.registry.mockReturnValue('MachineGuid    REG_SZ    11111111-2222-3333-4444-555555555555');
    dir = mkdtempSync(path.join(os.tmpdir(), 'traderapp-license-'));
    writeFileSync(path.join(dir, 'license-public.pem'), pair.publicKey.export({ type: 'spki', format: 'pem' }));
  });
  afterEach(() => { service?.dispose(); vi.useRealTimers(); rmSync(dir, { recursive: true, force: true }); });
  it('requires activation in packaged builds, including isolated profiles', () => {
    service = new LicenseRuntime(true, dir, dir);
    expect(service.status()).toMatchObject({ state: 'missing', mode: 'licensed', device: code });
    expect(new LicenseRuntime(false, dir, dir).status().mode).toBe('development');
  });
  it('fails closed when device, encryption or build key are unavailable', () => {
    mocks.available.mockReturnValue(false);
    expect(new LicenseRuntime(true, dir, dir).status().state).not.toBe('active');
    mocks.available.mockReturnValue(true); mocks.registry.mockReturnValue('');
    expect(new LicenseRuntime(true, dir, dir).status().state).not.toBe('active');
    expect(new LicenseRuntime(true, path.join(dir, 'missing'), dir).status().state).toBe('configuration');
  });
  it('allows quitting without starting an activated session', async () => {
    service = new LicenseRuntime(true, dir, dir);
    mocks.message.mockResolvedValue({ response: 2 });
    expect(await service.activate()).toBe(false);
  });
  it('imports, persists and reloads a valid license; a copied license cannot replace it', async () => {
    service = new LicenseRuntime(true, dir, dir);
    const file = path.join(dir, 'customer.traderlicense');
    writeFileSync(file, token()); mocks.open.mockResolvedValue({ canceled: false, filePaths: [file] });
    expect((await service.importFile()).state).toBe('active');
    const saved = readFileSync(path.join(dir, 'activation.bin'));
    expect(new LicenseRuntime(true, dir, dir).status().state).toBe('active');
    writeFileSync(file, token(null, deviceCode('other')));
    expect((await service.importFile()).state).toBe('invalid');
    expect(service.status().state).toBe('active');
    expect(readFileSync(path.join(dir, 'activation.bin'))).toEqual(saved);
  });
  it('expires an already running session and preserves the journal files', async () => {
    writeFileSync(path.join(dir, 'activation.bin'), JSON.stringify({ token: token(now + 30_000), lastSeen: now }));
    writeFileSync(path.join(dir, 'traderapp.sqlite'), 'journal must remain');
    service = new LicenseRuntime(true, dir, dir);
    expect(await service.activate()).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(service.status().state).toBe('expired'); expect(mocks.quit).toHaveBeenCalledOnce(); expect(mocks.relaunch).toHaveBeenCalledOnce();
    expect(readFileSync(path.join(dir, 'traderapp.sqlite'), 'utf8')).toBe('journal must remain');
  });
  it('rejects corrupted activation storage and persisted clock rollback', () => {
    writeFileSync(path.join(dir, 'activation.bin'), 'broken');
    expect(new LicenseRuntime(true, dir, dir).status().state).toBe('invalid');
    writeFileSync(path.join(dir, 'activation.bin'), JSON.stringify({ token: token(), lastSeen: now + 600_000 }));
    expect(new LicenseRuntime(true, dir, dir).status().state).toBe('clock');
  });
});
