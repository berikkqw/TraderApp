// Owner-only tool: this file and license-owner/ are never included in Setup.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vault = path.join(root, 'license-owner');
const secret = path.join(vault, 'issuer.dpapi');
const publicFile = path.join(root, 'build-resources/license-public.pem');
function dpapi(value, decrypt = false) {
  if (process.platform !== 'win32') throw new Error('This issuer uses Windows DPAPI. Run it under the owner Windows account.');
  const script = `Add-Type -AssemblyName System.Security; $data=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); $result=[System.Security.Cryptography.ProtectedData]::${decrypt ? 'Unprotect' : 'Protect'}($data,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Convert]::ToBase64String($result))`;
  return Buffer.from(execFileSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', script], { input: Buffer.from(value).toString('base64'), encoding: 'utf8', windowsHide: true, timeout: 15000, maxBuffer: 32768 }).trim(), 'base64');
}
function privateKey() { return createPrivateKey(dpapi(readFileSync(secret), true).toString('utf8')); }
function writeNew(file, content) { writeFileSync(file, content, { flag: 'wx', mode: 0o600 }); }
const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'init') {
    if (existsSync(secret) || existsSync(publicFile)) throw new Error('Issuer already exists. Never overwrite it: existing licenses depend on this public key.');
    mkdirSync(vault, { recursive: true });
    const pair = generateKeyPairSync('ed25519');
    const protectedKey = dpapi(pair.privateKey.export({ format: 'pem', type: 'pkcs8' }));
    writeNew(secret, protectedKey);
    writeNew(publicFile, pair.publicKey.export({ format: 'pem', type: 'spki' }));
    console.log('Issuer initialized. Private key is encrypted for this Windows account. Back it up with export-backup before distributing licenses.');
  } else if (command === 'issue') {
    let [device, holder, expiry = 'permanent', output] = args;
    if (device === 'this-pc') {
      const registry = execFileSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/reg.exe'), ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
      const guid = /MachineGuid\s+REG_SZ\s+([a-f0-9-]{36})/i.exec(registry)?.[1];
      if (!guid) throw new Error('Cannot read device identity.');
      device = createHash('sha256').update(`com.traderapp.desktop:device:v1:${guid.toLowerCase()}`).digest('hex');
    }
    if (!device || !/^[a-f0-9]{64}$/.test(device) || !holder?.trim() || holder.length > 100 || !output) throw new Error('Usage: issue DEVICE_CODE "Customer name" permanent|YYYY-MM-DD OUTPUT.traderlicense');
    const issuedAt = Date.now();
    const expiresAt = expiry === 'permanent' ? null : Date.parse(`${expiry}T00:00:00.000Z`);
    if (expiresAt !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) || !Number.isSafeInteger(expiresAt) || expiresAt <= issuedAt || new Date(expiresAt).toISOString().slice(0, 10) !== expiry)) throw new Error('Expiry must be a real future UTC date. The license expires at the START of that date.');
    const key = privateKey();
    if (createPublicKey(key).export({ format: 'pem', type: 'spki' }).toString() !== readFileSync(publicFile, 'utf8')) throw new Error('Issuer does not match the application public key.');
    const claims = { version: 1, product: 'com.traderapp.desktop', id: randomUUID(), device, holder: holder.trim(), issuedAt, expiresAt };
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    writeNew(path.resolve(output), `TA1.${payload}.${sign(null, Buffer.from(`TA1.${payload}`), key).toString('base64url')}\n`);
    console.log('License file created. Send only this .traderlicense file to the customer.');
  } else if (command === 'sign-update') {
    const [archive, output] = args;
    const version = JSON.parse(readFileSync(path.join(root,'package.json'),'utf8')).version;
    if (!archive || !output || path.basename(archive) !== `TraderApp-${version}-Windows-x64.zip`) throw new Error('Usage: sign-update TraderApp-VERSION-Windows-x64.zip NEW_MANIFEST.json');
    const data=readFileSync(path.resolve(archive));
    if (!data.length || data.length > 512*1024*1024) throw new Error('Invalid update package size');
    const key=privateKey();
    if (createPublicKey(key).export({format:'pem',type:'spki'}).toString()!==readFileSync(publicFile,'utf8')) throw new Error('Issuer mismatch');
    const manifest={product:'com.traderapp.desktop',version,platform:'win32-x64',url:`https://github.com/berikkqw/TraderApp-releases/releases/download/v${version}/TraderApp-${version}-Windows-x64.zip`,sha256:createHash('sha256').update(data).digest('hex'),bytes:data.length,publishedAt:new Date().toISOString()};
    const payload=Buffer.from(JSON.stringify(manifest)).toString('base64url');
    writeNew(path.resolve(output),JSON.stringify({payload,signature:sign(null,Buffer.from(`TU1.${payload}`),key).toString('base64url')},null,2)+'\n');
    console.log('Signed update manifest created. Private signing key was not exported.');
  } else if (command === 'export-backup') {
    const password = process.env.TRADERAPP_LICENSE_BACKUP_PASSWORD;
    if (!args[0] || !password || password.length < 16) throw new Error('Set TRADERAPP_LICENSE_BACKUP_PASSWORD to at least 16 characters and provide a NEW backup file path.');
    writeNew(path.resolve(args[0]), privateKey().export({ format: 'pem', type: 'pkcs8', cipher: 'aes-256-cbc', passphrase: password }));
    console.log('Encrypted portable backup created. Keep it offline, separate from its password.');
  } else if (command === 'restore-backup') {
    if (existsSync(secret) || existsSync(publicFile)) throw new Error('Restore only into a clean owner workspace; existing issuer keys will not be overwritten.');
    const password = process.env.TRADERAPP_LICENSE_BACKUP_PASSWORD;
    if (!args[0] || !password) throw new Error('Provide the encrypted backup path and TRADERAPP_LICENSE_BACKUP_PASSWORD.');
    const key = createPrivateKey({ key: readFileSync(path.resolve(args[0])), passphrase: password });
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('Wrong issuer key type.');
    mkdirSync(vault, { recursive: true });
    writeNew(secret, dpapi(key.export({ format: 'pem', type: 'pkcs8' })));
    writeNew(publicFile, createPublicKey(key).export({ format: 'pem', type: 'spki' }));
    console.log('Issuer restored for the current Windows account.');
  } else throw new Error('Commands: init | issue DEVICE "Customer" permanent|YYYY-MM-DD OUTPUT.traderlicense | export-backup FILE | restore-backup FILE');
} catch (error) {
  // Never echo child-process objects: they may contain private-key pipe input.
  console.error(error instanceof Error && !('stderr' in error) ? error.message : 'Issuer operation failed. Check Windows account, file permissions and backup password.');
  process.exitCode = 1;
}
