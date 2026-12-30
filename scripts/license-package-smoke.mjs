import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, writeFile, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { getCurrentFuseWire, FuseV1Options } from '@electron/fuses';
import { FuseState } from '@electron/fuses/dist/constants.js';
import { listPackage } from '@electron/asar';
const root = fileURLToPath(new URL('..', import.meta.url));
const unpacked = path.resolve(root, process.env.TRADERAPP_PACKAGE_DIR || 'release/win-unpacked');
const exe = path.join(unpacked, 'TraderApp.exe');
const artifacts = path.join(root, '.artifacts/licensing');
await mkdir(artifacts, { recursive: true });
const profile = await mkdtemp(path.join(os.tmpdir(), 'traderapp-license-packaged-'));
const env = { ...process.env, TRADERAPP_USER_DATA: profile };
delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS; delete env.VITE_DEV_SERVER_URL;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const children = new Set();
function launch(binary, args, override = env) {
  const child = spawn(binary, args, { env: override, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  let output = '';
  child.stdout.on('data', b => { output += b.toString(); }); child.stderr.on('data', b => { output += b.toString(); });
  child.on('error', () => {});
  return { child, output: () => output };
}
async function stop(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.kill(); await Promise.race([exited, delay(3000)]);
  }
  children.delete(child);
}
let browser;
try {
  const wire = await getCurrentFuseWire(exe);
  assert.equal(wire[FuseV1Options.RunAsNode], FuseState.DISABLE);
  assert.equal(wire[FuseV1Options.EnableNodeOptionsEnvironmentVariable], FuseState.DISABLE);
  assert.equal(wire[FuseV1Options.EnableNodeCliInspectArguments], FuseState.DISABLE);
  assert.equal(wire[FuseV1Options.EnableEmbeddedAsarIntegrityValidation], FuseState.ENABLE);
  assert.equal(wire[FuseV1Options.OnlyLoadAppFromAsar], FuseState.ENABLE);
  const asarPath = path.join(unpacked, 'resources/app.asar');
  const files = listPackage(asarPath);
  assert.ok(files.some(f => f.endsWith('license-public.pem')));
  assert.ok(!files.some(f => /license-owner|issuer\.dpapi|\.traderlicense|license-owner\.mjs|\.private\.pem/.test(f)));
  const locked = launch(exe, []);
  await delay(2500);
  assert.equal(locked.child.exitCode, null, 'Unlicensed build should wait at native activation dialog');
  await assert.rejects(access(path.join(profile, 'traderapp.sqlite')), 'Database must not open before activation');
  await stop(locked.child);

  // Prepare only a synthetic profile with an actual Windows safeStorage state.
  // This uses the development Electron binary, never a production bypass.
  const bootstrap = path.join(artifacts, 'prepare-activation.cjs');
  const testLicense = path.join(profile, 'qa.traderlicense');
  execFileSync(process.execPath, [path.join(root, 'scripts/license-owner.mjs'), 'issue', 'this-pc', 'Local packaging QA', 'permanent', testLicense], { windowsHide: true, stdio: 'pipe', timeout: 20000 });
  await writeFile(bootstrap, `const {app,safeStorage}=require('electron');const fs=require('node:fs');const path=require('node:path');app.setPath('userData',process.argv[2]);app.whenReady().then(()=>{const token=fs.readFileSync(process.argv[3],'utf8').trim();fs.writeFileSync(path.join(app.getPath('userData'),'activation.bin'),safeStorage.encryptString(JSON.stringify({token,lastSeen:Date.now()})));app.quit();}).catch(()=>app.exit(1));`);
  const preparation = launch(path.join(root, 'node_modules/electron/dist/electron.exe'), [bootstrap, profile, testLicense]);
  const prepared = await Promise.race([new Promise(resolve => preparation.child.once('exit', resolve)), delay(15000).then(() => 'timeout')]);
  assert.equal(prepared, 0, 'safeStorage preparation must succeed'); children.delete(preparation.child);
  const running = launch(exe, ['--remote-debugging-port=19376']);
  for (let attempt = 0; attempt < 100; attempt++) {
    try { browser = await chromium.connectOverCDP('http://127.0.0.1:19376', { timeout: 500 }); break; } catch { await delay(150); }
  }
  assert.ok(browser, `Licensed build must open its window: ${running.output().slice(-1000)}`);
  const page = browser.contexts()[0].pages()[0] ?? await browser.contexts()[0].waitForEvent('page');
  await page.waitForFunction(() => !!window.desktop);
  await page.getByRole('heading', { level: 1 }).waitFor();
  const status = await page.evaluate(() => window.desktop.invoke('license:status', undefined));
  assert.equal(status.mode, 'licensed'); assert.equal(status.state, 'active');
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  const accounts = await page.evaluate(() => window.desktop.invoke('accounts:list', undefined));
  assert.ok(accounts);
  // 2.0: the overview group holds the MT5 overview and the MT5 accounts page.
  await page.locator('[data-destination="dashboard"]').click();
  await page.getByTestId('workspace-section-tabs').locator('button').nth(1).click();
  await page.getByTestId('v2-accounts').waitFor();
  await page.locator('[data-destination="dailyPlan"]').click();
  await page.getByTestId('v2-plan').waitFor();
  await page.locator('[data-destination="settings"]').click();
  await page.getByTestId('update-settings').waitFor();
  const updateState = await page.evaluate(() => window.desktop.invoke('update:status', undefined));
  assert.equal(updateState.current, JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version);
  assert.equal(updateState.packaged, true);
  await page.getByTestId('developer-card').waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Лицензия', exact: true }).count(), 0, 'Settings must not show the licence');
  await page.screenshot({ path: path.join(artifacts, 'licensed-settings.png'), fullPage: true });
  await browser.close(); browser = null; await stop(running.child);

  const modified = path.join(artifacts, 'tamper-app');
  await cp(unpacked, modified, { recursive: true });
  const changedAsar = path.join(modified, 'resources/app.asar');
  const bytes = await readFile(changedAsar);
  const marker = bytes.indexOf(Buffer.from('LICENSE_REQUIRED'));
  assert.ok(marker > 0); bytes[marker] = 'X'.charCodeAt(0); await writeFile(changedAsar, bytes);
  const badProfile = await mkdtemp(path.join(os.tmpdir(), 'traderapp-license-tampered-'));
  const tampered = launch(path.join(modified, 'TraderApp.exe'), [], { ...env, TRADERAPP_USER_DATA: badProfile });
  await Promise.race([new Promise(resolve => tampered.child.once('exit', resolve)), delay(6000)]);
  assert.notEqual(tampered.child.exitCode, null, 'Changed ASAR must terminate');
  await assert.rejects(access(path.join(badProfile, 'traderapp.sqlite')));
  await stop(tampered.child);
  await writeFile(path.join(artifacts, 'verification.json'), JSON.stringify({ version: JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version, fuses: true, privateKeyExcluded: true, unlicensedDatabaseBlocked: true, windowsSafeStorage: true, licensedLaunch: true, settings: true, modifiedAsarBlocked: true }, null, 2));
  console.log('License package smoke passed: activation gate, Windows safeStorage, licensed UI, fuses, private-key exclusion and modified-ASAR rejection.');
} finally {
  await browser?.close().catch(() => {});
  for (const child of children) await stop(child);
}
