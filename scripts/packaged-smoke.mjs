import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const unpacked = path.join(root, 'release', 'win-unpacked');
const executablePath = path.join(unpacked, 'TraderApp.exe');
const resources = path.join(unpacked, 'resources', 'app.asar.unpacked');
await access(executablePath);
await access(path.join(unpacked, 'resources', 'icon.ico'));
await access(path.join(resources, 'node_modules', 'better-sqlite3', 'prebuilds', 'win32-x64.node'));
const bridge = path.join(resources, 'dist-electron', 'electron', 'mt5-bridge');
await access(path.join(bridge, 'bridge.py'));
await access(path.join(bridge, 'requirements.txt'));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-packaged-smoke-'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE;
delete env.VITE_DEV_SERVER_URL;
const ru = JSON.parse(await readFile(path.join(root, 'src', 'i18n', 'ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src', 'i18n', 'kk.json'), 'utf8'));
let app;
const errors = [];
async function launch() {
  app = await electron.launch({ executablePath, args: [], env, timeout: 30000 });
  const page = await app.firstWindow();
  page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('heading', { level: 1 }).waitFor();
  assert.equal(await app.evaluate(({ app }) => app.isPackaged), true);
  assert.equal(await app.evaluate(({ app }) => app.getName()), 'TraderApp Test');
  assert.equal(await app.evaluate(() => process.getBuiltinModule('node:path').basename(process.execPath)), 'TraderApp.exe');
  assert.equal(await app.evaluate(({ nativeImage }) => nativeImage.createFromPath(
    process.getBuiltinModule('node:path').join(process.resourcesPath, 'icon.ico')).isEmpty()), false);
  return page;
}
try {
  let page = await launch();
  assert.match(page.url(), /^file:.*app\.asar\/dist\/index\.html$/);
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  assert.equal(await page.evaluate(() => typeof window.process), 'undefined');
  const navigate = async (language, key) => {
  const primary = ({dashboard:'dashboard',accounts:'dashboard',riskDesk:'dashboard',analysis:'analysis',chart:'analysis',markets:'analysis',dailyPlan:'dailyPlan',strategies:'dailyPlan',lotCalculator:'dailyPlan',journal:'journal',calendar:'journal',archive:'journal',settings:'settings'})[key];
  await page.locator('[data-destination="'+primary+'"]').click();
  if(key!==primary) await page.getByTestId('workspace-section-tabs').getByRole('button',{name:language.navigation[key],exact:true}).click();
};
  assert.equal(await page.getByRole('navigation').getByRole('button').count(), 5);
  await navigate(ru, 'strategies');
  const context=await page.evaluate(()=>window.desktop.invoke('analysis:context',undefined));
  assert.ok(context.ok);
  const h1Strategy=context.value.strategies.find(s=>s.strategy.id==='strategy:template:ict-smc-h1');
  assert.deepEqual(h1Strategy.strategy.timeframes,['H1','M5']);
  assert.equal(h1Strategy.config.analyzerId,'ict');
  await page.locator('[data-template-key="ict-smc-h1"]').click();
  assert.ok(await page.getByText('ICT + SMC · H1 → M5',{exact:true}).count());
  await page.locator('[data-template-key="ict2"]').click();
  await page.getByText('ICT 2 · PO3 / OB / IFVG',{exact:true}).waitFor();
  assert.equal(await page.getByTestId('course-diagram').count()>0,true);
  const glossary=page.getByTestId('trading-glossary');
  await glossary.locator(':scope > summary').click();
  await glossary.getByRole('textbox').fill('EMA');
  await glossary.getByText('Exponential Moving Average',{exact:true}).waitFor();
  await navigate(ru, 'markets');
  await page.getByTestId('markets-page').waitFor();
  const marketSnapshot = await page.evaluate(() => window.desktop.invoke('markets:snapshot', undefined));
  assert.equal(marketSnapshot.ok, true);
  assert.equal(marketSnapshot.value.quotes.length, 18);
  assert.deepEqual(await page.evaluate(() => window.desktop.invoke('markets:history', { id: 'invalid', range: 'day' })), { ok: false, error: 'INVALID_REQUEST' });

  await navigate(ru, 'accounts');
  await page.getByTestId('account-hub').waitFor();
  await page.getByTestId('provider-binance').click();
  const connections = await page.evaluate(() => window.desktop.invoke('exchange:list', undefined));
  assert.deepEqual(connections, { ok: true, data: [] }, 'Packaged exchange migrations and IPC must work on a fresh profile');
  await page.getByTestId('provider-bybit').click();
  await page.getByTestId('account-journal').click();
  await page.getByTestId('create-prop-account').waitFor();
  assert.deepEqual(await page.evaluate(() => window.desktop.invoke('broker:cloud-status', undefined)), { ok: true, value: { configured: false, region: null } }, 'Packaged one-time cloud setup must start unconfigured');
  assert.equal(await page.getByTestId('provider-binance').locator('img').evaluate(image => image.complete && image.naturalWidth > 0), true);
  assert.equal(await page.getByTestId('provider-bybit').locator('img').evaluate(image => image.complete && image.naturalWidth > 0), true);
  const workerAsset = await app.evaluate(({ app }) => {
    const assets = process.getBuiltinModule('node:fs').readdirSync(`${app.getAppPath()}/dist/assets`);
    return assets.find(name => /^analysis\.worker-.+\.js$/.test(name));
  });
  assert.ok(workerAsset, 'Packaged app must include its analysis worker asset');
  const workerResult = await page.evaluate(asset => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(`./assets/${asset}`, location.href), { type: 'module' });
    const timer = setTimeout(() => { worker.terminate(); reject(new Error('Packaged worker timed out')); }, 30000);
    const finish = callback => { clearTimeout(timer); worker.terminate(); callback(); };
    let progressCount = 0;
    worker.onerror = event => finish(() => reject(new Error(event.message)));
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') progressCount++;
      if (data.type === 'error') finish(() => reject(new Error(data.error)));
      if (data.type === 'result') finish(() => resolve({ ...data.result, progressCount }));
    };
    const candles = Array.from({ length: 80 }, (_, index) => {
      const open = 100 + Math.sin(index / 3) * 10, close = open + Math.cos(index) * 2;
      return { time: 1_760_000_000 + index * 900, open, high: Math.max(open, close) + 2,
        low: Math.min(open, close) - 2, close, volume: 100 };
    });
    worker.postMessage({ jobId: 1, cached: [], input: {
      selection: { provider: 'binance', symbol: 'BTCUSDT', timeframe: 'M15' }, candles,
      sessions: { utcOffsetMinutes: 0, asia: { enabled: true, startMinute: 0, endMinute: 540 },
        london: { enabled: true, startMinute: 480, endMinute: 1020 }, newYork: { enabled: true, startMinute: 780, endMinute: 1320 } },
      strategies: ['snr', 'smc', 'ict', 'ict2'].map(analyzerId => ({ strategyId: analyzerId, analyzerId })),
    } });
  }), workerAsset);
  assert.equal(workerResult.candleCount, 80);
  assert.equal(workerResult.progressCount, 4);
  assert.deepEqual(workerResult.strategies.map(item => item.analyzerId).sort(), ['ict', 'ict2', 'smc', 'snr']);
  for (const result of workerResult.strategies) {
    assert.equal(result.error, null);
    assert.ok(result.currentAnalysis);
    assert.ok(result.overallStats);
  }
  await navigate(ru, 'settings');
  await page.locator('#language:enabled').waitFor();
  await page.locator('#language').selectOption('kk');
  await page.getByRole('heading', { level: 1, name: kk.navigation.settings, exact: true }).waitFor();
  await page.locator('#language:enabled').waitFor();
  await navigate(kk, 'lotCalculator');
  await page.getByTestId('futures-risk-tab').click();
  for(const [key,value] of Object.entries({deposit:'20',riskPercent:'1',entry:'100',stopLoss:'99.5',takeProfit:'101.3'}))await page.getByTestId('risk-'+key).fill(value);
  await page.getByTestId('risk-result-quantity').waitFor();
  await page.getByText('TP орындалса таза P&L',{exact:true}).waitFor();
  assert.equal(await page.getByTestId('risk-leverage').inputValue(),'20');
  await navigate(kk,'riskDesk');await page.getByTestId('risk-desk').waitFor();
  const protection=await page.evaluate(()=>window.desktop.invoke('risk:snapshot',undefined));assert.ok(protection.ok);assert.equal(protection.value.gate.blocked,false);
  await page.getByTestId('risk-tab-statistics').click();await page.getByText('Тек жабылған және сигналға байланыстырылған нақты мәмілелер.',{exact:false}).waitFor();
  await navigate(kk,'analysis');
  await page.getByTestId('card-profile').selectOption('ict-smc-h1');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('traderapp.analysis.watchlist.v1')??'[]')[0]?.profile==='ict-smc-h1');
  await app.close();
  app = undefined;
  page = await launch();
  await navigate(kk,'analysis');
  assert.equal(await page.getByTestId('card-profile').inputValue(),'ict-smc-h1','H1/M5 profile survives restart');
  await navigate(kk, 'settings');
  await page.locator('#language:enabled').waitFor();
  assert.equal(await page.locator('#language').inputValue(), 'kk');
  await navigate(kk, 'lotCalculator');
  await page.getByTestId('futures-risk-tab').click();
  assert.equal(await page.getByTestId('risk-riskPercent').inputValue(),'1','Risk preferences survive restart');
  assert.equal(await page.getByTestId('risk-entry').inputValue(),'','Stale signal prices must not persist');
  assert.deepEqual(errors, [], 'Packaged renderer should have no uncaught errors');
  console.log('Packaged Windows smoke passed: ASAR startup, manual/prop/Binance/Bybit hub and exchange IPC/migrations, real analysis worker/CSP, all four analyzers, SQLite persistence, preload isolation, RU/KK, unpacked MT5 bridge/native SQLite.');
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(userData), os.tmpdir());
  assert.ok(path.basename(userData).startsWith('traderapp-packaged-smoke-'));
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
