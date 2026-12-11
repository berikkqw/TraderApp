import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-analysis-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData }; delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
const bootstrap = path.join(userData, 'analysis-bootstrap.mjs');
await mkdir(artifacts, { recursive: true });
await writeFile(bootstrap, `import { installAnalysisTransport } from ${JSON.stringify(pathToFileURL(path.join(root, 'scripts/fixtures/analysis-transport.mjs')).href)};\ninstallAnalysisTransport();\nawait import(${JSON.stringify(pathToFileURL(path.join(root, 'dist-electron/electron/main.js')).href)});\n`);
const errors = []; let app, page;
const invoke = (channel, request) => page.evaluate(({ channel, request }) => window.desktop.invoke(channel, request), { channel, request });
const value = async (channel, request) => { const result = await invoke(channel, request); assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
const navigate = (language, key) => page.getByRole('navigation').getByRole('button', { name: language.navigation[key], exact: true }).click();
const card = id => page.locator(`[data-testid="analysis-strategy-card"][data-strategy-id="${id}"]`);
async function ready(language = ru) {
  await page.getByTestId('analysis-market-status').filter({ hasText: language.chart.status.live }).waitFor();
  await page.getByTestId('analysis-as-of').waitFor({ timeout: 60000 });
  await page.getByTestId('analysis-running').waitFor({ state: 'hidden' });
}
async function launch(language = ru) {
  app = await electron.launch({ args: [bootstrap], cwd: root, env, timeout: 30000 });
  page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.getByRole('heading', { level: 1 }).waitFor(); await navigate(language, 'analysis'); await ready(language);
}
try {
  await launch();
  assert.match(page.url(), /^file:/);
  const context = await value('analysis:context');
  const smcId = context.strategies.find(row => row.config.analyzerId === 'smc').strategy.id;
  assert.equal(await page.getByTestId('analysis-strategy-card').count(), 5);
  assert.ok((await page.getByTestId('analysis-disclaimer').innerText()).length > 50);
  await card(smcId).getByTestId('analysis-up').filter({ hasText: '%' }).waitFor();
  for (const id of ['analysis-up', 'analysis-down', 'analysis-win-rate']) {
    const text = await card(smcId).getByTestId(id).innerText();
    assert.match(text, /%/); assert.match(text, /n=\d+/);
    assert.ok(Number(/n=(\d+)/.exec(text)[1]) >= 30, 'Synthetic BOS fixture must produce a substantial matching cohort');
    assert.ok(text.includes(ru.analysis.confidence.medium) || text.includes(ru.analysis.confidence.high));
  }
  assert.equal(await page.locator('canvas').count(), 0, 'Strategy desk does not draw a trading chart');
  assert.equal(await page.getByTestId('analysis-overlay-toggle').count(), 0);
  assert.ok(await card(smcId).getByTestId('analysis-price-area').count() > 0, 'Confirmed zones are explained beneath probabilities');
  assert.ok(await card(smcId).locator('[data-testid="analysis-event"][data-analysis-kind="bos"]').count() > 0);
  await card(smcId).getByTestId('analysis-events').locator('summary').click();
  assert.match(await card(smcId).getByTestId('analysis-events').innerText(), /UTC/);
  assert.equal(await page.getByTestId('analysis-market-controls').getAttribute('open'), null, 'Market controls are secondary');
  await page.getByTestId('analysis-manage-strategies').click();
  await page.getByTestId('strategies-page').waitFor();
  await navigate(ru, 'analysis'); await ready();
  await page.screenshot({ path: path.join(artifacts, 'analysis-ru.png'), fullPage: true });
  await card(smcId).screenshot({ path: path.join(artifacts, 'analysis-card-ru.png') });

  // Returning to identical closed data uses the renderer-lifetime cache.
  await navigate(ru, 'journal'); await page.getByTestId('journal-page').waitFor(); assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 0);
  await navigate(ru, 'analysis'); await ready();
  assert.ok((await card(smcId).innerText()).includes(ru.analysis.cached));
  const before = await page.getByTestId('analysis-as-of').innerText();
  const upBefore = await card(smcId).getByTestId('analysis-up').innerText();
  const areasBefore = await card(smcId).getByTestId('analysis-price-context').innerText();
  const closeBefore = await page.getByTestId('analysis-close-price').innerText();
  await app.evaluate(() => globalThis.__chartSmoke.formingTick());
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.getByTestId('analysis-as-of').innerText(), before);
  assert.equal(await card(smcId).getByTestId('analysis-up').innerText(), upBefore);
  assert.equal(await card(smcId).getByTestId('analysis-price-context').innerText(), areasBefore);
  assert.equal(await page.getByTestId('analysis-close-price').innerText(), closeBefore);
  await app.evaluate(() => globalThis.__chartSmoke.closeCurrent());
  await page.waitForFunction(previous => { const node = document.querySelector('[data-testid="analysis-as-of"]'); return node && node.textContent !== previous; }, before);
  await ready();

  const custom = (await value('strategies:create', { name: 'Smoke custom checklist', description: '', markets: [], timeframes: [], rules: [] })).strategy;
  await page.getByTestId('analysis-refresh').click(); await card(custom.id).getByTestId('analysis-analyzer').waitFor();
  assert.equal(await card(custom.id).getByTestId('analysis-analyzer').inputValue(), '');
  await card(custom.id).getByTestId('analysis-analyzer').selectOption('snr');
  await page.waitForFunction(async id => { const r = await window.desktop.invoke('analysis:context'); return r.ok && r.value.strategies.find(row => row.strategy.id === id)?.config.analyzerId === 'snr'; }, custom.id);
  await ready();
  await page.getByTestId('analysis-market-controls').locator('summary').click();
  await page.getByTestId('analysis-symbol').selectOption('ETHUSDT');
  await page.getByTestId('analysis-timeframe').selectOption('H1'); await ready();
  assert.equal(await page.getByTestId('analysis-symbol').inputValue(), 'ETHUSDT');
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 1);
  await page.getByTestId('analysis-provider').selectOption('forex');
  await page.getByTestId('analysis-no-data').filter({ hasText: ru.chart.errors.API_KEY_REQUIRED }).waitFor();
  assert.equal(await page.getByTestId('analysis-as-of').count(), 0);
  assert.equal(await page.getByTestId('analysis-up').count(), 0);
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 0);

  await navigate(ru, 'settings'); await page.locator('#language:enabled').selectOption('kk');
  await navigate(kk, 'analysis'); await ready(kk);
  assert.equal(await card(custom.id).getByTestId('analysis-analyzer').inputValue(), 'snr');
  assert.equal(await page.getByTestId('analysis-disclaimer').innerText(), kk.analysis.disclaimer);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700));
  await page.waitForFunction(() => innerWidth < 1000);
  assert.equal(await page.locator('main').evaluate(node => node.scrollWidth <= node.clientWidth), true);
  await page.screenshot({ path: path.join(artifacts, 'analysis-kk.png') });
  await app.close(); app = null; await launch(kk);
  assert.equal(await card(custom.id).getByTestId('analysis-analyzer').inputValue(), 'snr');
  assert.deepEqual(errors, [], 'Analysis renderer and worker should have no uncaught/CSP errors');
  console.log('Analysis desktop smoke passed: chart-free strategy desk, close-based zones and historical structure, estimates with n/confidence, custom strategy navigation, worker cache, forming/closed candle separation, model bindings/persistence, compact market context, API-key fallback, cleanup, RU/KK and responsive layout.');
} catch (error) {
  if (page && !page.isClosed()) { await page.screenshot({ path: path.join(artifacts, 'analysis-smoke-failure.png') }); console.error(await page.getByRole('alert').allTextContents()); console.error(errors); }
  throw error;
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(path.resolve(userData)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(userData).startsWith('traderapp-analysis-smoke-'));
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
