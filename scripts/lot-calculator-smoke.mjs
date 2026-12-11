import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-lot-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE;
let app, page;
const errors = [];
const field = name => page.locator(`#lot-${name}`);
const instruments = () => page.evaluate(() => window.desktop.invoke('instruments:list', undefined));
async function launch(language = ru) {
  app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 30000 });
  page = await app.firstWindow();
  page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.getByRole('navigation').getByRole('button', { name: language.navigation.lotCalculator, exact: true }).click();
  await field('instrument').locator('option[value="instrument:EURUSD"]').waitFor({ state: 'attached' });
}
async function prices(entry, stop, target) {
  await field('entry').fill(entry);
  await field('stop-loss').fill(stop);
  await field('take-profit').fill(target);
}
async function value(testId, expected) {
  await page.waitForFunction(({ testId, expected }) => {
    const text = document.querySelector(`[data-testid="${testId}"]`)?.textContent ?? '';
    return parseFloat(text.replace(/\s/g, '').replace(',', '.')) === expected;
  }, { testId, expected });
}
async function error(code) {
  await page.getByTestId('lot-validation-errors').getByText(ru.lotCalculator.errors[code], { exact: true }).waitFor();
  assert.equal(await page.getByTestId('lot-size').count(), 0, 'Invalid input must clear the displayed size');
}
try {
  await mkdir(artifacts, { recursive: true });
  await launch();
  const account = await page.evaluate(() => window.desktop.invoke('accounts:create', {
    name: 'Lot sizing USD', broker: 'Manual fixture', type: 'demo', currency: 'USD', startingBalanceMinor: 1_000_000,
  }));
  // The fixture bypasses the account form/store; start a fresh renderer snapshot.
  await page.reload();
  await page.getByRole('heading', { level: 1 }).waitFor();
  // Navigate through Accounts so the calculator must respect the selected account.
  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.accounts, exact: true }).click();
  await page.getByTestId('account-journal').click();
  
  await page.getByRole('tab', { name: new RegExp(ru.accounts.demoAccounts) }).click();
  await page.getByTestId('balance-value').waitFor();
  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.lotCalculator, exact: true }).click();
  await page.waitForFunction(id => document.querySelector('#lot-account')?.value === id, account.account.id);
  assert.equal(await field('balance').inputValue(), '10000.00');
  assert.equal(await field('currency').inputValue(), 'USD');
  assert.equal(await field('currency').isDisabled(), true);
  await field('instrument').selectOption('instrument:EURUSD');
  await prices('1.1', '1.095', '1.11');
  await value('lot-size', 0.2);
  await value('lot-sl-distance', 50);
  await value('lot-profit', 200);
  assert.equal(await page.getByTestId('lot-breakdown').getByRole('listitem').count(), 9);
  assert.match(await page.getByTestId('lot-rr').innerText(), /1\s*:\s*2/);
  await page.locator('#main-content').evaluate(element => { element.scrollTop = 0; });
  await page.screenshot({ path: path.join(artifacts, 'lot-calculator-ru.png') });
  await page.getByTestId('lot-result').screenshot({ path: path.join(artifacts, 'lot-calculator-formulas.png') });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'Calculator must fit the app width');

  await field('risk-mode').selectOption('amount');
  await field('risk').fill('75');
  await value('lot-size', 0.15);
  await value('lot-actual-risk', 75);
  await field('risk').fill('4.99');
  await page.getByTestId('lot-below-minimum').waitFor();
  await value('lot-size', 0);
  await field('risk').fill('100');
  await field('stop-loss').fill('1.1');
  await error('ZERO_SL_DISTANCE');
  await field('direction').selectOption('buy');
  await field('stop-loss').fill('1.105');
  await error('SL_WRONG_SIDE');
  await field('direction').selectOption('auto');
  await field('take-profit').fill('1.09');
  await value('lot-size', 0.2);
  assert.equal(await page.getByTestId('lot-direction').innerText(), ru.lotCalculator.sell);

  await field('instrument').selectOption('instrument:USDJPY');
  await prices('160', '159.5', '161');
  await error('CONVERSION_REQUIRED');
  await field('conversion-rate').fill('0.00625');
  await value('lot-size', 0.32);
  await value('lot-pip-value', 6.25);
  await field('account').selectOption('manual');
  assert.equal(await field('balance').inputValue(), '10000.00');
  await field('currency').selectOption('KZT');
  assert.equal(await field('conversion-rate').inputValue(), '');
  await error('CONVERSION_REQUIRED');
  await field('currency').selectOption('USD');
  await field('instrument').selectOption('instrument:XAUUSD');
  await prices('2000', '1995', '2010');
  await error('INCOMPLETE_SPECS');
  const goldRow = page.getByTestId('spec-row-XAUUSD');
  await goldRow.getByRole('button', { name: `${ru.lotCalculator.edit} XAUUSD`, exact: true }).click();
  for (const [key, input] of Object.entries({ contractSize: '100', pipSize: '0.01', pipValue: '1', minLot: '0.01', lotStep: '0.01' })) {
    await page.locator(`#spec-XAUUSD-${key}`).fill(input);
  }
  await goldRow.getByRole('button', { name: ru.lotCalculator.saveSpecs, exact: true }).click();
  await value('lot-size', 0.2);
  const gold = (await instruments()).find(item => item.symbol === 'XAUUSD');
  assert.equal(gold.contractSize, 100);
  assert.equal(gold.specificationStatus, 'verified');
  assert.match(gold.specificationNote, /User-confirmed/);
  assert.equal(gold.brokerSymbol, 'GOLD');
  const invalid = await page.evaluate(gold => window.desktop.invoke('instruments:update', {
    id: gold.id, expectedUpdatedAt: gold.updatedAt, contractSize: 100, pipSize: 0, pipValue: 1, pipValueCurrency: 'USD', minLot: 0.01, lotStep: 0.01,
  }), gold);
  assert.deepEqual(invalid, { ok: false, error: 'VALIDATION_ERROR' });

  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.settings, exact: true }).click();
  await page.locator('#language:enabled').waitFor();
  await page.locator('#language').selectOption('kk');
  await page.getByRole('navigation').getByRole('button', { name: kk.navigation.lotCalculator, exact: true }).click();
  await field('instrument').selectOption('instrument:XAUUSD');
  await prices('2000', '1995', '2010');
  await value('lot-size', 0.2);
  assert.equal(await page.locator('html').getAttribute('lang'), 'kk');
  assert.equal(await page.getByRole('heading', { level: 2, name: kk.lotCalculator.resultTitle, exact: true }).count(), 1);
  const content = await page.getByTestId('lot-calculator-page').innerText();
  assert.doesNotMatch(content, /lotCalculator\./, 'All calculator labels should be translated');
  await page.locator('#main-content').evaluate(element => { element.scrollTop = 0; });
  await page.screenshot({ path: path.join(artifacts, 'lot-calculator-kk.png') });

  await app.close(); app = undefined;
  await launch(kk);
  assert.equal((await instruments()).find(item => item.symbol === 'XAUUSD').pipValue, 1);
  await field('instrument').selectOption('instrument:XAUUSD');
  await prices('2000', '1995', '2010');
  await value('lot-size', 0.2);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700));
  await page.waitForFunction(() => window.innerWidth < 1000);
  assert.equal(await page.locator('#main-content').evaluate(element => element.scrollWidth <= element.clientWidth), true, 'Narrow layouts must contain their horizontal table scroll');
  assert.deepEqual(errors, [], 'Calculator renderer should have no uncaught errors');
  console.log('Lot calculator desktop smoke passed: selected account prefill, manual sizing, risk modes, floor/minimum, side validation, conversion/reset, specification edits + persistence, RU/KK.');
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(userData), os.tmpdir());
  assert.ok(path.basename(userData).startsWith('traderapp-lot-smoke-'));
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
