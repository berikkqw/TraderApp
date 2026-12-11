import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, verify } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const source = fileURLToPath(new URL('./license-owner.mjs', import.meta.url));
const temp = mkdtempSync(path.join(os.tmpdir(), 'traderapp-issuer-qa-'));
function workspace(name) {
  const root = path.join(temp, name);
  mkdirSync(path.join(root, 'scripts'), { recursive: true });
  mkdirSync(path.join(root, 'build-resources'));
  const tool = path.join(root, 'scripts/license-owner.mjs'); copyFileSync(source, tool);
  return { root, tool };
}
function run(work, args, password) {
  return execFileSync(process.execPath, [work.tool, ...args], { cwd: work.root, windowsHide: true, timeout: 20000, stdio: 'pipe', env: { ...process.env, TRADERAPP_LICENSE_BACKUP_PASSWORD: password ?? '' } });
}
try {
  const original = workspace('original'); const restored = workspace('restored');
  run(original, ['init']);
  const publicKey = readFileSync(path.join(original.root, 'build-resources/license-public.pem'), 'utf8');
  assert.throws(() => run(original, ['init']), 'Existing issuer must never be overwritten');
  const password = randomBytes(32).toString('base64url');
  const backup = path.join(temp, 'backup.private.pem'); run(original, ['export-backup', backup], password);
  assert.match(readFileSync(backup, 'utf8'), /BEGIN ENCRYPTED PRIVATE KEY/);
  assert.throws(() => run(restored, ['restore-backup', backup], 'wrong-password'), 'Wrong backup password must fail');
  run(restored, ['restore-backup', backup], password);
  assert.equal(readFileSync(path.join(restored.root, 'build-resources/license-public.pem'), 'utf8'), publicKey);
  const output = path.join(temp, 'client.traderlicense');
  run(restored, ['issue', 'a'.repeat(64), 'QA customer', 'permanent', output]);
  const [prefix, payload, signature] = readFileSync(output, 'utf8').trim().split('.');
  assert.equal(prefix, 'TA1');
  assert.ok(verify(null, Buffer.from(`${prefix}.${payload}`), publicKey, Buffer.from(signature, 'base64url')));
  assert.throws(() => run(restored, ['issue', 'a'.repeat(64), 'QA customer', 'permanent', output]), 'Existing license must not be overwritten');
  console.log('Issuer lifecycle passed: DPAPI, overwrite protection, encrypted backup, wrong-password rejection, restore and signature verification. Real owner keys were not used.');
} finally {
  // Only this mkdtemp-owned test directory is removed.
  assert.ok(path.basename(temp).startsWith('traderapp-issuer-qa-'));
  rmSync(temp, { recursive: true, force: true });
}
