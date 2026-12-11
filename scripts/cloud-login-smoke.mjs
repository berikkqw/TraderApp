import assert from 'node:assert/strict';
import { mkdtemp, readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';

const root = process.cwd();
const profile = await mkdtemp(path.join(os.tmpdir(), 'traderapp-cloud-login-smoke-'));
const ru = JSON.parse(await readFile('src/i18n/ru.json', 'utf8'));
const kk = JSON.parse(await readFile('src/i18n/kk.json', 'utf8'));
const labels = JSON.parse(await readFile('src/i18n/brokerLogin.ru.json', 'utf8'));
const kkLabels = JSON.parse(await readFile('src/i18n/brokerLogin.kk.json', 'utf8'));
const hub = JSON.parse(await readFile('src/i18n/accountHub.ru.json', 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: profile, TRADERAPP_PYTHON: path.join(profile, 'missing-python.exe') };
delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
let app;
const errors = [];

function installSyntheticTransport() {
  globalThis.__cloudLoginRequests = [];
  let creates = 0;
  globalThis.fetch = async (target, options) => {
    const url = new URL(String(target));
    if (options.headers['auth-token'] !== 'synthetic-cloud-token' || options.redirect !== 'error') throw new Error('Unexpected cloud credentials or redirect policy');
    globalThis.__cloudLoginRequests.push({ host: url.host, path: url.pathname, method: options.method, transaction: options.headers['transaction-id'] ?? null });
    const response = (body, status = 200, headers) => new Response(JSON.stringify(body), { status, headers });
    const metadata = id => ({ _id: id, login: id === 'existing-cloud' ? '222222' : '131313', server: id === 'existing-cloud' ? 'OtherBroker-MT5' : 'PropFirm-MT5', region: 'new-york', version: 5, type: 'cloud-g2', state: 'DEPLOYED', connectionStatus: 'CONNECTED' });
    if (url.host === 'mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai') {
      if (options.method === 'GET' && url.pathname === '/users/current/accounts') {
        return response(url.searchParams.get('query') === '222222' ? { count: 1, items: [metadata('existing-cloud')] } : { count: 0, items: [] });
      }
      if (options.method === 'POST' && url.pathname === '/users/current/accounts') {
        const body = JSON.parse(options.body);
        if (body.login !== '131313' || body.password !== 'synthetic-investor-password' || body.platform !== 'mt5' || body.type !== 'cloud-g2' || body.magic !== 0 || !options.headers['transaction-id']) throw new Error('Invalid synthetic provisioning request');
        creates++;
        return creates === 1 ? response({}, 202, { 'Retry-After': '1' }) : response({ id: 'new-cloud' }, 201);
      }
      if (options.method === 'GET' && url.pathname === '/users/current/accounts/new-cloud') return response(metadata('new-cloud'));
      throw new Error('Unexpected provisioning operation');
    }
    if (url.host === 'mt-client-api-v1.new-york.agiliumtrade.ai' && options.method === 'GET') {
      const existing = url.pathname.includes('/existing-cloud/');
      if (url.pathname.endsWith('/account-information')) return response({ platform: 'mt5', login: existing ? 222222 : 131313, server: existing ? 'OtherBroker-MT5' : 'PropFirm-MT5', currency: 'USD', type: 'ACCOUNT_TRADE_MODE_REAL', balance: 10000, equity: 10125, investorMode: true });
      if (url.pathname.endsWith('/positions')) return response([{ id: existing ? '7002' : '7001', identifier: existing ? '7002' : '7001', time: new Date(Date.now() - 60000).toISOString(), type: 'POSITION_TYPE_BUY', volume: 0.1, openPrice: 1.1, currentPrice: 1.1125, stopLoss: 1.09, takeProfit: 1.13, unrealizedProfit: 125, unrealizedSwap: 0, symbol: 'EURUSD' }]);
      if (url.pathname.includes('/history-deals/time/')) return response([]);
    }
    throw new Error('Unexpected cloud endpoint or method');
  };
}

async function launch(bootstrap) {
  app = await electron.launch({ args: [bootstrap], cwd: root, env, timeout: 30000 });
  const page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('navigation').waitFor(); return page;
}

try {
  const bootstrap = path.join(profile, 'cloud-login-bootstrap.mjs');
  await writeFile(bootstrap, `(${installSyntheticTransport.toString()})();\nawait import(${JSON.stringify(pathToFileURL(path.join(root, 'dist-electron/electron/main.js')).href)});\n`);
  let page = await launch(bootstrap);
  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.accounts, exact: true }).click();
  await page.getByTestId('provider-xm').click();
  await page.getByTestId('xm-overview').getByRole('button', { name: hub.addAccount, exact: true }).first().click();
  let dialog = page.getByTestId('broker-connect-dialog');
  assert.equal(await dialog.locator('#broker-provider').inputValue(), 'cloud-login');
  await dialog.getByTestId('cloud-gateway-status').getByText(labels.setupRequired, { exact: true }).waitFor();
  await dialog.locator('#cloud-setup-token').fill('synthetic-cloud-token');
  await dialog.getByRole('button', { name: labels.saveSetup, exact: true }).click();
  await dialog.getByTestId('cloud-gateway-status').getByText(labels.configured, { exact: true }).waitFor();
  assert.deepEqual(await app.evaluate(() => globalThis.__cloudLoginRequests), [], 'Configuring never calls MetaApi');
  assert.equal(await dialog.locator('#cloud-setup-token').inputValue(), '');
  await dialog.locator('#broker-kind').selectOption('prop');
  await dialog.locator('#broker-company').fill('Prop Firm');
  await dialog.locator('#broker-name').fill('Funded account');
  await dialog.locator('#broker-server').fill('PropFirm-MT5');
  await dialog.locator('#broker-login').fill('131313');
  await dialog.locator('#broker-password').fill('synthetic-investor-password');
  assert.equal(await dialog.getByTestId('cloud-login-connect').isDisabled(), true);
  await dialog.locator('#cloud-consent').check();
  await dialog.getByTestId('cloud-login-connect').click();
  await dialog.getByTestId('cloud-login-pending').waitFor();
  assert.equal((await page.evaluate(() => window.desktop.invoke('accounts:list', undefined))).accounts.length, 0);
  await dialog.getByTestId('cloud-login-connect').click();
  await dialog.getByTestId('cloud-login-pending').waitFor();
  assert.equal((await app.evaluate(() => globalThis.__cloudLoginRequests)).filter(row => row.method === 'POST').length, 1, 'Early retry must not send another POST');
  await page.waitForTimeout(1100);
  await dialog.getByTestId('cloud-login-connect').click();
  await dialog.waitFor({ state: 'hidden' });
  const accounts = await page.evaluate(() => window.desktop.invoke('accounts:list', undefined));
  assert.equal(accounts.accounts.length, 1);
  assert.equal(accounts.accounts[0].brokerBalanceMinor, 1000000);
  assert.equal(accounts.accounts[0].brokerEquityMinor, 1012500);
  const connected = await page.evaluate(id => window.desktop.invoke('accounts:get', { id }), accounts.accounts[0].id);
  assert.equal(connected.positions.length, 1);
  assert.equal(connected.positions[0].symbol, 'EURUSD');
  assert.equal(connected.positions[0].profit, 125);
  const serialized = JSON.stringify(accounts);
  assert.ok(serialized.includes('Prop Firm')); assert.ok(!serialized.includes('synthetic-'));
  const requests = await app.evaluate(() => globalThis.__cloudLoginRequests);
  const posts = requests.filter(row => row.method === 'POST');
  assert.equal(posts.length, 2); assert.equal(posts[0].transaction, posts[1].transaction, 'Pending retry uses same provisioning transaction');
  assert.ok(requests.filter(row => row.host.startsWith('mt-client-api')).every(row => row.method === 'GET'));
  await mkdir('.artifacts', { recursive: true });
  await page.screenshot({ path: '.artifacts/cloud-login-account-ru.png', fullPage: true });

  // Saved setup survives application restart; API token is not read back to the renderer.
  await app.close(); app = null; page = await launch(bootstrap);
  assert.deepEqual(await page.evaluate(() => window.desktop.invoke('broker:cloud-status', undefined)), { ok: true, value: { configured: true, region: 'new-york' } });
  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.accounts, exact: true }).click();
  await page.getByTestId('provider-xm').click();
  await page.getByTestId('xm-overview').getByRole('button', { name: hub.addAccount, exact: true }).first().click();
  dialog = page.getByTestId('broker-connect-dialog');
  await dialog.getByTestId('cloud-gateway-status').getByText(labels.configured, { exact: true }).waitFor();
  assert.equal(await dialog.locator('#cloud-setup-token').inputValue(), '');
  await dialog.locator('#broker-kind').selectOption('other');
  await dialog.locator('#broker-company').fill('Other Broker');
  await dialog.locator('#broker-server').fill('OtherBroker-MT5');
  await dialog.locator('#broker-login').fill('222222');
  await dialog.locator('#broker-password').fill('another-investor-password');
  await dialog.locator('#cloud-consent').check();
  await dialog.getByTestId('cloud-login-connect').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.ok((await app.evaluate(() => globalThis.__cloudLoginRequests)).every(row => row.method === 'GET'), 'Existing matching cloud session is reused without provisioning');
  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.settings, exact: true }).click();
  await page.locator('#language:enabled').selectOption('kk');
  await page.getByRole('navigation').getByRole('button', { name: kk.navigation.accounts, exact: true }).click();
  await page.getByTestId('provider-xm').click();
  const kkHub = JSON.parse(await readFile('src/i18n/accountHub.kk.json', 'utf8'));
  await page.getByTestId('xm-overview').getByRole('button', { name: kkHub.addAccount, exact: true }).first().click();
  dialog = page.getByTestId('broker-connect-dialog');
  await dialog.getByTestId('cloud-gateway-status').getByText(kkLabels.configured, { exact: true }).waitFor();
  await dialog.screenshot({ path: '.artifacts/cloud-login-dialog-kk.png' });
  await dialog.getByText(kkLabels.changeSetup, { exact: true }).click();
  await dialog.getByRole('button', { name: kkLabels.forgetSetup, exact: true }).click();
  await dialog.getByTestId('cloud-gateway-status').getByText(kkLabels.setupRequired, { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.desktop.invoke('broker:cloud-status', undefined)), { ok: true, value: { configured: false, region: null } });
  assert.deepEqual(errors, []);
  console.log('Cloud login UI smoke passed: generic prop login, consent gate, encrypted one-time setup/restart/forget, 202 retry transaction, existing-session reuse, balances and positions, RU/KK. Synthetic HTTPS only; no trading requests.');
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(profile), os.tmpdir()); assert.ok(path.basename(profile).startsWith('traderapp-cloud-login-smoke-'));
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
