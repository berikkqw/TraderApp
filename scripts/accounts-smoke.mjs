import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-accounts-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE;
let app;
let page;
const errors = [];
const button = name => page.getByRole('button', { name, exact: true });
const snapshot = () => page.evaluate(() => window.desktop.invoke('accounts:list', undefined));
const detail = id => page.evaluate(id => window.desktop.invoke('accounts:get', { id }), id);

async function launch() {
  app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 30000 });
  page = await app.firstWindow();
  page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.accounts, exact: true }).click();
  await page.getByTestId('account-journal').click();
  
  await page.getByTestId('totals-real').waitFor();
}

async function confirmSave() {
  await page.getByRole('dialog').getByRole('button', { name: ru.accounts.review, exact: true }).click();
  await page.getByTestId('confirmation-dialog').getByRole('button', { name: ru.accounts.confirmSave, exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
}

async function createAccount(name, type, currency, balance) {
  await page.getByRole('button', { name: `+ ${ru.accounts.createAccount}`, exact: true }).click();
  const form = page.getByTestId('account-form');
  await form.getByLabel(ru.accounts.name, { exact: true }).fill(name);
  await form.locator('[name="account-broker"]').fill('XM Kazakhstan · MT5');
  await form.getByLabel(ru.accounts.type, { exact: true }).selectOption(type);
  await form.getByLabel(ru.accounts.currency, { exact: true }).selectOption(currency);
  await form.locator('[name="starting-balance"]').fill(balance);
  await confirmSave();
  await page.getByTestId('balance-value').waitFor();
  return (await snapshot()).accounts.find(account => account.name === name).id;
}

async function cash(type, amount, note) {
  await button(`+ ${ru.accounts.addTransaction}`).click();
  const form = page.getByTestId('transaction-form');
  await form.getByLabel(ru.accounts.operation, { exact: true }).selectOption(type);
  await form.locator('[name="transaction-amount"]').fill(amount);
  const past = new Date(Date.now() - (type === 'deposit' ? 2 : 1) * 86_400_000);
  const pad = value => String(value).padStart(2, '0');
  await form.locator('[name="transaction-date"]').fill(`${past.getFullYear()}-${pad(past.getMonth() + 1)}-${pad(past.getDate())}T12:00`);
  await form.getByLabel(ru.accounts.note, { exact: true }).fill(note);
  await confirmSave();
}

try {
  await mkdir(artifacts, { recursive: true });
  await launch();
  assert.equal((await snapshot()).accounts.length, 0);
  const realId = await createAccount('XM live', 'real', 'USD', '1000.10');
  await cash('deposit', '250.20', 'initial funding');
  await cash('withdrawal', '100.05', 'withdrawal test');
  assert.equal((await detail(realId)).account.currentBalanceMinor, 115025);

  const depositRow = page.getByRole('row').filter({ hasText: 'initial funding' });
  await depositRow.getByRole('button', { name: new RegExp(`^${ru.accounts.editTransaction}`) }).click();
  await page.getByTestId('transaction-form').locator('[name="transaction-amount"]').fill('300.20');
  await confirmSave();
  assert.equal((await detail(realId)).account.currentBalanceMinor, 120025);
  const chart = page.getByRole('img', { name: new RegExp(`^${ru.accounts.chartDescription.split(':')[0]}:`) });
  await chart.locator('.recharts-area-curve').waitFor({ state: 'attached' });
  await chart.screenshot({ path: path.join(artifacts, 'accounts-curve.png') });

  const withdrawalRow = page.getByRole('row').filter({ hasText: 'withdrawal test' });
  await withdrawalRow.getByRole('button', { name: new RegExp(`^${ru.accounts.deleteTransaction}`) }).click();
  await page.getByRole('dialog').getByRole('button', { name: ru.accounts.cancel, exact: true }).click();
  assert.equal((await detail(realId)).transactions.length, 2);
  await withdrawalRow.getByRole('button', { name: new RegExp(`^${ru.accounts.deleteTransaction}`) }).click();
  await page.getByRole('dialog').getByRole('button', { name: ru.accounts.confirmDelete, exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal((await detail(realId)).account.currentBalanceMinor, 130030);

  await button(ru.accounts.edit).first().click();
  const form = page.getByTestId('account-form');
  assert.equal(await form.getByLabel(ru.accounts.currency, { exact: true }).isDisabled(), true);
  await form.locator('[name="starting-balance"]').fill('2000.10');
  await confirmSave();
  assert.equal((await detail(realId)).account.currentBalanceMinor, 230030);
  await page.locator('#main-content').evaluate(element => { element.scrollTop = 0; });
  await page.screenshot({ path: path.join(artifacts, 'accounts-real.png'), fullPage: true });

  const demoId = await createAccount('Practice', 'demo', 'USD', '5000');
  assert.equal(await page.getByRole('tab', { name: new RegExp(ru.accounts.demoAccounts) }).getAttribute('aria-selected'), 'true');
  const euroId = await createAccount('Euro ledger', 'real', 'EUR', '300');
  const totals = (await snapshot()).totals;
  assert.deepEqual(totals.map(({ type, currency, currentBalanceMinor }) => ({ type, currency, currentBalanceMinor })), [
    { type: 'real', currency: 'EUR', currentBalanceMinor: 30000 },
    { type: 'real', currency: 'USD', currentBalanceMinor: 230030 },
    { type: 'demo', currency: 'USD', currentBalanceMinor: 500000 },
  ]);
  assert.equal(await page.evaluate(async id => {
    try { await window.desktop.invoke('transactions:create', { accountId: id, type: 'deposit', amountMinor: -1, occurredAt: new Date().toISOString(), note: '' }); return false; } catch { return true; }
  }, realId), true);

  await button(ru.accounts.delete).first().click();
  await page.getByRole('dialog').getByRole('button', { name: ru.accounts.cancel, exact: true }).click();
  assert.equal((await snapshot()).accounts.length, 3);
  await button(ru.accounts.delete).first().click();
  await page.getByRole('dialog').getByRole('button', { name: ru.accounts.confirmDelete, exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal((await snapshot()).accounts.some(account => account.id === euroId), false);

  await app.close(); app = undefined;
  await launch();
  assert.equal((await detail(realId)).account.currentBalanceMinor, 230030);
  assert.equal((await snapshot()).accounts.some(account => account.id === demoId), true);
  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.settings, exact: true }).click();
  await page.locator('#language:enabled').waitFor();
  await page.locator('#language').selectOption('kk');
  await page.getByRole('navigation').getByRole('button', { name: kk.navigation.accounts, exact: true }).click();
  await page.getByTestId('account-journal').click();
  
  await page.getByRole('tab', { name: new RegExp(kk.accounts.realAccounts) }).waitFor();
  await page.getByTestId('balance-value').waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), 'kk');
  await page.screenshot({ path: path.join(artifacts, 'accounts-kk.png'), fullPage: true });
  assert.deepEqual(errors, [], 'Accounts renderer should have no uncaught errors');
  console.log('Accounts desktop smoke passed: confirmed account/cash CRUD, cancellation, balance precision, currency lock, Real/Demo + currency totals, restart persistence, RU/KK.');
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(userData), os.tmpdir());
  assert.ok(path.basename(userData).startsWith('traderapp-accounts-smoke-'));
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
