import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';

const root = process.cwd(), profile = await mkdtemp(path.join(os.tmpdir(), 'traderapp-eight-cards-'));
const bootstrap = path.join(profile, 'bootstrap.mjs');
// Synthetic transport only; no production credentials or remote requests.
await writeFile(bootstrap, `
import { installChartTransport } from ${JSON.stringify(pathToFileURL(path.join(root, 'scripts/fixtures/chart-transport.mjs')).href)};
installChartTransport();
const original = globalThis.fetch;
globalThis.fetch = async (input, options) => {
 const url = new URL(String(input));
 if (url.origin === 'https://api.twelvedata.com' && url.pathname === '/time_series') {
  const step = {'1min':60,'5min':300,'15min':900,'1h':3600,'4h':14400,'1day':86400}[url.searchParams.get('interval')];
  const end = Math.floor(Date.now()/1000/step)*step;
  return new Response(JSON.stringify({values:Array.from({length:500},(_,i)=>({datetime:new Date((end-(500-i)*step)*1000).toISOString().slice(0,19).replace('T',' '),open:'100',high:'102',low:'98',close:'101'}))}));
 }
 if (url.pathname === '/api/v3/exchangeInfo') {
  const body = await (await original(input, options)).json();
  body.symbols.push({...body.symbols[0],symbol:'XRPUSDT',baseAsset:'XRP'});
  return new Response(JSON.stringify(body));
 }
 if (url.searchParams.get('symbol') === 'XRPUSDT') url.searchParams.set('symbol','SOLUSDT');
 return original(url, options);
};
await import(${JSON.stringify(pathToFileURL(path.join(root, 'dist-electron/electron/main.js')).href)});
`);
const env = { ...process.env, TRADERAPP_USER_DATA: profile };
delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
let app;
try {
 app = await electron.launch({ args: [bootstrap], cwd: root, env });
 await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(w => w.hide()));
 const page = await app.firstWindow(), errors = [];
 page.setDefaultTimeout(30_000);
 page.on('pageerror', e => errors.push(e.message));
 const configured = await page.evaluate(() => window.desktop.invoke('chart:settings-set', {apiKey:'synthetic-test-key'}));
 assert.equal(configured.ok,true);
 await page.locator('[data-destination=analysis]').click();
 const form = page.locator('.analysis-add-market'), selects = form.locator('select');
 const add = form.getByRole('button', {name:'Добавить карточку',exact:true});
 for (const symbol of ['ETHUSDT','SOLUSDT','XRPUSDT']) {
  await selects.nth(1).selectOption(symbol); await add.click();
 }
 await selects.nth(2).selectOption('H1');
 assert.equal(await add.isDisabled(),true,'A fifth crypto card is blocked');
 await selects.nth(0).selectOption('forex');
 await selects.nth(2).selectOption('M15');
 for (const symbol of ['EURUSD','GBPUSD','USDJPY','XAUUSD']) {
  await selects.nth(1).selectOption(symbol); await add.click();
 }
 await selects.nth(1).selectOption('US30');
 assert.equal(await add.isDisabled(),true,'A fifth Forex card is blocked');
 const ready = () => page.waitForFunction(() => {
  const cards=[...document.querySelectorAll('[data-testid="signal-card"]')];
  return cards.length===8 && cards.every(c=>c.getAttribute('data-asof'));
 },null,{timeout:120_000});
 await ready();
 assert.equal(await page.locator('[data-testid="signal-card"][data-provider="binance"]').count(),4);
 assert.equal(await page.locator('[data-testid="signal-card"][data-provider="forex"]').count(),4);
 assert.equal(await page.locator('.signal-toast').count(),0,'No bootstrap entry alerts');
 const stored = await page.evaluate(()=>localStorage.getItem('traderapp.analysis.watchlist.v1'));
 await page.reload();
 await page.locator('[data-destination=analysis]').click();
 await ready();
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('traderapp.analysis.watchlist.v1'))),JSON.parse(stored));
 const first = page.locator('[data-testid="signal-card"][data-provider="forex"]').first();
 await first.getByRole('button',{name:'Удалить',exact:true}).click();
 await selects.nth(0).selectOption('forex');
 await selects.nth(1).selectOption('EURUSD');
 assert.equal(await add.isEnabled(),true);
 await add.click(); await ready();
 const sockets = await app.evaluate(()=>globalThis.__chartSmoke.activeCount());
 await page.locator('[data-destination=dashboard]').click();
 assert.equal(await app.evaluate(()=>globalThis.__chartSmoke.activeCount()),sockets);
 assert.ok(sockets>=24 && sockets<=32,`Four crypto cards with ICT2 stay within subscription budget: ${sockets}`);
 assert.deepEqual(errors,[]);
 console.log('Eight-card smoke passed: 4 crypto + 4 Forex analyze, independent limits, reload persistence, remove/re-add, background streams, quiet bootstrap.');
} finally { await app?.close(); }
