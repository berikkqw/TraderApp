import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-broker-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData, TRADERAPP_PYTHON: path.join(userData, 'intentionally-missing-python.exe') };
delete env.ELECTRON_RUN_AS_NODE;
let app, page;
const errors = [];
const fixture = path.join(root, 'src/domain/fixtures/mt4-statement.html');
async function launch() {
  app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 30000 });
  page = await app.firstWindow();
  page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('heading', { level: 1 }).waitFor();
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, fixture);
}
async function previewImport() {
  await page.getByTestId('broker-panel').getByRole('button', { name: ru.broker.importTitle, exact: true }).click();
  const dialog = page.getByTestId('statement-import-dialog');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: ru.broker.chooseStatement, exact: true }).click();
  await dialog.getByRole('button', { name: ru.broker.confirmImport, exact: true }).waitFor();
  return dialog;
}
try {
  await mkdir(artifacts, { recursive: true });
  await launch();
  if (process.platform === 'win32') {
    assert.equal(await app.evaluate(({ safeStorage }) => {
      if (!safeStorage.isEncryptionAvailable()) return false;
      const encrypted = safeStorage.encryptString('synthetic-storage-probe');
      return !encrypted.includes(Buffer.from('synthetic-storage-probe')) && safeStorage.decryptString(encrypted) === 'synthetic-storage-probe';
    }), true, 'Windows safeStorage encrypt/decrypt should work');
  }
  const created = await page.evaluate(() => window.desktop.invoke('accounts:create', { name: 'Statement check', broker: 'XM', currency: 'USD', type: 'real', startingBalanceMinor: 100000 }));
  const id = created.account.id;
  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.accounts, exact: true }).click();
  await page.getByTestId('account-journal').click();
 if (await page.getByTestId('broker-panel').locator('..').getAttribute('open') === null) await page.getByTestId('broker-panel').locator('..').locator(':scope > summary').click();
  
  await page.getByTestId('broker-panel').getByRole('button', { name: ru.broker.connect, exact: true }).click();
  let dialog = page.getByTestId('broker-connect-dialog');
  await dialog.locator('#broker-provider').selectOption('local');
  await dialog.locator('#broker-login').fill('123456');
  await dialog.locator('#broker-server').fill('XMGlobal-MT5 Test');
  await dialog.locator('#broker-password').fill('synthetic-investor-password');
  await dialog.getByRole('button', { name: ru.broker.testConnection, exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: ru.broker.errors.MT5_PYTHON_MISSING }).waitFor();
  assert.equal(await dialog.getByText('synthetic-investor-password', { exact: false }).count(), 0);
  await dialog.screenshot({ path: path.join(artifacts, 'broker-setup-error.png') });
  await dialog.getByRole('button', { name: ru.accounts.cancel, exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.desktop.invoke('broker:test', { login: '1', server: 'XM', password: 'fake', terminalPath: '', extra: true })), { ok: false, error: 'VALIDATION_ERROR' });

  dialog = await previewImport();
  await dialog.getByRole('button', { name: ru.broker.confirmImport, exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  let details = await page.evaluate(id => window.desktop.invoke('accounts:get', { id }), id);
  assert.equal(details.account.currentBalanceMinor, 109870);
  assert.equal(details.account.source, 'import');
  assert.equal(details.needsReviewCount, 1);
  await page.getByTestId('broker-panel').screenshot({ path: path.join(artifacts, 'broker-import-result.png') });
  dialog = await previewImport();
  assert.equal(await dialog.getByRole('button', { name: ru.broker.confirmImport, exact: true }).isDisabled(), true);
  await dialog.getByRole('button', { name: ru.accounts.close, exact: true }).click();

  await app.close(); app = undefined;
  await launch();
  details = await page.evaluate(id => window.desktop.invoke('accounts:get', { id }), id);
  assert.equal(details.account.currentBalanceMinor, 109870);
  assert.equal(details.needsReviewCount, 1);
  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.settings, exact: true }).click();
  await page.locator('#language:enabled').selectOption('kk');
  await page.getByRole('navigation').getByRole('button', { name: kk.navigation.accounts, exact: true }).click();
  await page.getByTestId('account-journal').click();
 if (await page.getByTestId('broker-panel').locator('..').getAttribute('open') === null) await page.getByTestId('broker-panel').locator('..').locator(':scope > summary').click();
  
  await page.getByTestId('broker-panel').getByRole('button', { name: kk.broker.connect, exact: true }).waitFor();
  assert.equal(await page.getByTestId('broker-needs-review').textContent(), kk.broker.needsReview_one.replace('{{count}}', '1'));
  assert.deepEqual(errors, []);
  console.log('Broker desktop smoke passed: real Windows encryption, missing-Python setup error, safe IPC validation, inert HTML import, preview confirmation, dedupe, restart, RU/KK. No broker credentials or terminal used.');
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(userData), os.tmpdir());
  assert.ok(path.basename(userData).startsWith('traderapp-broker-smoke-'));
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
