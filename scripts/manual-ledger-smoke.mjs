import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-ledger-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const labels = JSON.parse(await readFile(path.join(root, 'src/i18n/manualLedger.ru.json'), 'utf8'));
const en = JSON.parse(await readFile(path.join(root, 'src/i18n/en.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
let app; let page; const errors = [];
async function launch() {
  const launchOptions = process.env.TRADERAPP_PACKAGED === '1'
    ? { executablePath: path.join(root, 'release', 'win-unpacked', 'TraderApp.exe'), args: [] }
    : { args: ['.'] };
  app = await electron.launch({ ...launchOptions, cwd: root, env, timeout: 30000 });
  if (process.env.TRADERAPP_PACKAGED === '1') assert.equal(await app.evaluate(({ app }) => app.getVersion()), '0.6.1');
  page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('heading', { level: 1 }).waitFor();
}
async function navigate(language = ru) {
  await page.getByRole('navigation').getByRole('button', { name: language.navigation.accounts, exact: true }).click();
  await page.getByTestId('account-journal').click();
  await page.getByTestId('manual-ledger').waitFor();
}
const ledger = id => page.evaluate(accountId => window.desktop.invoke('ledger:list', { accountId }), id);
const balance = id => page.evaluate(async id => (await window.desktop.invoke('accounts:get', { id })).account.currentBalanceMinor, id);
async function save() {
  const dialog = page.getByTestId('manual-ledger-form');
  await dialog.getByRole('button', { name: ru.dailyPlan.saveReview, exact: true }).click();
  await dialog.getByRole('button', { name: ru.dailyPlan.confirm, exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}
try {
  await mkdir(artifacts, { recursive: true }); await launch();
  const account = await page.evaluate(() => window.desktop.invoke('accounts:create', { name: 'XM · Manual', broker: 'XM', type: 'real', currency: 'USD', startingBalanceMinor: 100000 }));
  await navigate();
  await page.getByTestId('manual-ledger').getByRole('button', { name: labels.add, exact: true }).click();
  let dialog = page.getByTestId('manual-ledger-form');
  for (const [key, value] of Object.entries({ entryPrice: '1.1', exitPrice: '1.102', lots: '1', commission: '7', fees: '0.50', swap: '-1.25' })) await dialog.getByLabel(labels[key], { exact: true }).fill(value);
  await dialog.getByText('1191.25 USD', { exact: false }).waitFor();
  await page.screenshot({ path: path.join(artifacts, 'manual-ledger-form.png') });
  await save();
  assert.equal(await balance(account.account.id), 119125);
  assert.equal((await ledger(account.account.id)).value.rows.length, 1);
  await page.getByTestId('manual-ledger').getByRole('button', { name: ru.accounts.edit, exact: true }).click();
  dialog = page.getByTestId('manual-ledger-form');
  await dialog.getByLabel(labels.status, { exact: true }).selectOption('open');
  await dialog.getByLabel(labels.currentPrice, { exact: true }).fill('1.103');
  await save();
  assert.equal(await balance(account.account.id), 100000);
  assert.equal((await ledger(account.account.id)).value.equityMinor, 129125);
  await page.getByTestId('manual-ledger').getByRole('button', { name: ru.accounts.edit, exact: true }).click();
  await page.getByTestId('manual-ledger-form').getByLabel(labels.status, { exact: true }).selectOption('closed');
  await save(); assert.equal(await balance(account.account.id), 129125);
  await page.getByTestId('manual-ledger').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(artifacts, 'manual-ledger-ru.png') });
  await page.evaluate(async () => { await window.desktop.invoke('settings:set', { key: 'language', value: 'kk' }); await window.desktop.invoke('settings:set', { key: 'theme', value: 'day' }); });
  await app.close(); await launch(); await navigate(kk);
  assert.equal(await balance(account.account.id), 129125);
  assert.equal((await ledger(account.account.id)).value.rows[0].input.commissionMinor, 700);
  await page.getByTestId('manual-ledger').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(artifacts, 'manual-ledger-kk.png') });
  await page.getByTestId('manual-ledger').getByRole('button', { name: kk.accounts.delete, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: kk.accounts.delete, exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(await balance(account.account.id), 100000);
  await page.evaluate(() => window.desktop.invoke('settings:set', { key: 'language', value: 'en' }));
  await app.close(); await launch(); await navigate(en);
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  const crypto = await page.evaluate(() => window.desktop.invoke('accounts:create', { name: 'Binance manual', broker: 'Binance', type: 'real', currency: 'USDT', startingBalanceMinor: 100000 }));
  await page.evaluate(() => window.desktop.invoke('accounts:create', { name: 'Bybit manual', broker: 'Bybit', type: 'demo', currency: 'USDT', startingBalanceMinor: 50000 }));
  await app.close(); await launch(); await navigate(en);
  await page.getByRole('button', { name: /Binance manual/ }).click();
  await page.getByTestId('manual-ledger').getByRole('button', { name: en.manualLedger.add, exact: true }).click();
  dialog = page.getByTestId('manual-ledger-form');
  assert.equal(await dialog.getByLabel(en.manualLedger.instrument, { exact: true }).inputValue(), 'instrument:BTCUSDT');
  assert.equal(await dialog.getByLabel(en.manualLedger.contractSize, { exact: true }).inputValue(), '1');
  await dialog.getByLabel(en.entryUpdate.strategy, { exact: true }).selectOption('strategy:template:crypto-breakout');
  for (const [key,value] of Object.entries({entryPrice:'60000',exitPrice:'61000',lots:'0.1',stopLoss:'59000',commission:'2'})) await dialog.getByLabel(en.manualLedger[key], {exact:true}).fill(value);
  await dialog.getByTestId('trade-reminders').getByText(en.entryUpdate.warnings.RISK_LIMIT).waitFor();
  await dialog.getByTestId('ledger-pips').waitFor();
  await page.screenshot({ path: path.join(artifacts, 'manual-ledger-en-crypto.png') });
  await dialog.getByRole('button', { name: en.dailyPlan.saveReview, exact:true }).click();
  await dialog.getByRole('button', { name: en.dailyPlan.confirm, exact:true }).click();
  await dialog.waitFor({state:'hidden'});
  assert.equal(await balance(crypto.account.id),109800);
  const cryptoRow=(await ledger(crypto.account.id)).value.rows[0];
  assert.equal(cryptoRow.input.strategyId,'strategy:template:crypto-breakout');
  assert.equal(cryptoRow.input.stopLoss,59000);
  assert.equal(cryptoRow.input.pipSize,0.01);
  assert.deepEqual(errors, []);
  console.log('Manual ledger desktop smoke passed: net costs, open equity, close/edit/delete, RU/KK, persistence.');
} finally {
  if (app) await app.close().catch(() => {});
  if (path.dirname(path.resolve(userData)) === path.resolve(os.tmpdir()) && path.basename(userData).startsWith('traderapp-ledger-smoke-')) {
    await rm(userData, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}
