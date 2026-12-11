import assert from 'node:assert/strict';
import { mkdtemp, readFile, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
const root = process.cwd();
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-cloud-smoke-'));
const ru = JSON.parse(await readFile('src/i18n/ru.json','utf8'));
const kk = JSON.parse(await readFile('src/i18n/kk.json','utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData, TRADERAPP_PYTHON: path.join(userData,'missing-python.exe') };
delete env.ELECTRON_RUN_AS_NODE;
let app;
try {
  app = await electron.launch({ args: ['.'], cwd: root, env });
  await app.evaluate(() => {
    globalThis.fetch = async (url, options) => {
      if (options.method !== 'GET' || options.headers['auth-token'] !== 'synthetic-token') throw new Error('Unexpected cloud request');
      if (!String(url).startsWith('https://mt-client-api-v1.new-york.agiliumtrade.ai/users/current/accounts/synthetic-id/')) throw new Error('Unexpected host');
      const result = String(url).includes('account-information') ? { platform: 'mt5', login: 123456, server: 'XMGlobal-MT5 Test', currency: 'USD', type: 'ACCOUNT_TRADE_MODE_DEMO', balance: 2500, equity: 2510, investorMode: true } : [];
      return new Response(JSON.stringify(result));
    };
  });
  const page = await app.firstWindow(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.getByRole('navigation').getByRole('button',{name:ru.navigation.accounts,exact:true}).click();
  
  
  await page.getByTestId('provider-xm').click();
  const hub = JSON.parse(await readFile('src/i18n/accountHub.ru.json','utf8'));
  await page.getByTestId('xm-overview').getByRole('button',{name:hub.addAccount,exact:true}).first().click();
  const dialog=page.getByTestId('broker-connect-dialog');
  await dialog.locator('#broker-provider').selectOption('metaapi');
  assert.equal(await dialog.locator('#broker-password').count(),0);
  await dialog.locator('#broker-name').fill('XM cloud smoke');
  await dialog.locator('#broker-login').fill('123456');
  await dialog.locator('#broker-server').fill('XMGlobal-MT5 Test');
  await dialog.locator('#cloud-id').fill('synthetic-id');
  await dialog.locator('#cloud-token').fill('synthetic-token');
  await dialog.getByRole('button',{name:ru.broker.testConnection,exact:true}).click();
  await page.getByTestId('broker-test-result').waitFor();
  await mkdir('.artifacts',{recursive:true});
  await dialog.screenshot({path:'.artifacts/metaapi-dialog-ru.png'});
  await dialog.getByRole('button',{name:ru.broker.confirmConnect,exact:true}).click();
  await dialog.waitFor({state:'hidden'});
  const accounts=await page.evaluate(()=>window.desktop.invoke('accounts:list',undefined));
  // Inspect via typed account list without ever retrieving credentials.
  const serialized=JSON.stringify(accounts); assert.ok(serialized.includes('XM (MetaApi Cloud)'));assert.ok(!serialized.includes('synthetic-token'));
  await page.getByRole('navigation').getByRole('button',{name:ru.navigation.settings,exact:true}).click();
  await page.locator('#language:enabled').selectOption('kk');
  await page.getByRole('navigation').getByRole('button',{name:kk.navigation.accounts,exact:true}).click();
  
  await page.getByTestId('broker-panel').waitFor();
  await page.screenshot({path:'.artifacts/metaapi-account-kk.png'});
  assert.deepEqual(errors,[]);
  console.log('MetaApi UI smoke passed: cloud connect through typed IPC, missing Python, real encrypted storage, RU/KK, secret absent from account reads. Synthetic HTTPS responses only.');
} finally {
  if(app)await app.close();
  assert.equal(path.dirname(userData),os.tmpdir());assert.ok(path.basename(userData).startsWith('traderapp-cloud-smoke-'));
  await rm(userData,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
