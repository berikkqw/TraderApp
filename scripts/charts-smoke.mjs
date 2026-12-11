import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';
import { openDatabase } from '../dist-electron/electron/db.js';
import { createAccount } from '../dist-electron/electron/accounts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-charts-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData }; delete env.ELECTRON_RUN_AS_NODE;
const bootstrap = path.join(userData, 'chart-bootstrap.mjs');
const errors = []; let app, page;
const invoke = (channel, request) => page.evaluate(({ channel, request }) => window.desktop.invoke(channel, request), { channel, request });
async function value(channel, request) { const result = await invoke(channel, request); assert.equal(result.ok, true, JSON.stringify(result)); return result.value; }
const drawings = (symbol = 'BTCUSDT') => value('chart:drawings-list', { provider: 'binance', symbol });
const navigate = (language, key) => page.getByRole('navigation').getByRole('button', { name: language.navigation[key], exact: true }).click();
const pane = (index = 0) => page.getByTestId(`chart-pane-${index}`);
async function live(index = 0, language = ru) {
  await pane(index).getByTestId('chart-status').filter({ hasText: language.chart.status.live }).waitFor();
  await page.waitForFunction(index => {
    const node = document.querySelector(`[data-testid="chart-pane-${index}"] [data-testid="chart-status"]`);
    return node && /[45]\d\d/.test(node.textContent);
  }, index);
}
async function launch(language = ru) {
  app = await electron.launch({ args: [bootstrap], cwd: root, env, timeout: 30000 });
  page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('heading', { level: 1 }).waitFor(); await navigate(language, 'chart'); await live(0, language);
}
async function point(x, y) {
  const overlay = pane().getByTestId('chart-drawing-overlay'); await overlay.scrollIntoViewIfNeeded();
  const box = await overlay.boundingBox(); assert.ok(box && box.width > 100 && box.height > 100);
  const position = { x: box.x + box.width * x, y: box.y + box.height * y };
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid="chart-drawing-overlay"]')?.getAttribute('data-testid'), position);
  assert.equal(hit, 'chart-drawing-overlay', 'Drawing overlay must receive tool clicks');
  return position;
}
async function createDrawing(kind, anchors) {
  const before = (await drawings()).length;
  await pane().getByTestId(`drawing-tool-${kind}`).click();
  if (kind === 'text') await pane().getByTestId('drawing-text').fill('План / жоспар');
  for (const [x, y] of anchors) { const position = await point(x, y); await page.mouse.click(position.x, position.y); }
  await page.waitForFunction(count => document.querySelectorAll('[data-testid="chart-pane-0"] [data-testid="chart-drawing-list"] button').length === count, before + 1);
  const created = (await drawings()).find(item => item.kind === kind); assert.ok(created); return created;
}

try {
  await mkdir(artifacts, { recursive: true });
  await writeFile(bootstrap, `import { installChartTransport } from ${JSON.stringify(pathToFileURL(path.join(root, 'scripts/fixtures/chart-transport.mjs')).href)};\ninstallChartTransport();\nawait import(${JSON.stringify(pathToFileURL(path.join(root, 'dist-electron/electron/main.js')).href)});\n`);
  const db = openDatabase(path.join(userData, 'traderapp.sqlite'));
  try {
    const accountId = createAccount(db, { name: 'Chart reference', broker: '', type: 'demo', currency: 'USD', startingBalanceMinor: 1_000_000 }).account.id;
    db.prepare(`INSERT INTO trades(id,account_id,symbol,side,status,volume,entry_price,stop_loss,take_profit,floating_pnl_minor,opened_at,created_at,updated_at)
      VALUES ('chart-open',?,'BTCUSDT','buy','open',0.1,60000,59000,61500,1234,?,?,?)`).run(accountId, new Date().toISOString(), new Date().toISOString(), new Date().toISOString());
  } finally { db.close(); }
  await launch();
  assert.equal((await value('chart:symbols', { provider: 'binance' })).length, 3);
  assert.equal(await pane().locator('canvas').count() > 0, true);
  const originalCanvas = await pane().locator('canvas').first().elementHandle();
  const initialHistoryRequests = await app.evaluate(() => globalThis.__chartSmoke.historyRequests.length);
  for (const theme of ['day', 'night']) {
    await page.getByTestId('topbar-theme').selectOption(theme);
    await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, theme);
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[data-testid="chart-pane-0"] canvas');
      if (!(canvas instanceof HTMLCanvasElement)) return false;
      const probe = document.createElement('span'); probe.style.color = 'var(--color-panel)'; document.body.appendChild(probe);
      const color = getComputedStyle(probe).color.match(/\d+/g)?.slice(0, 3).map(Number); probe.remove();
      if (!color) return false;
      const pixels = canvas.getContext('2d').getImageData(2, 2, 8, 8).data;
      // Grid/crosshair strokes may cross the sample: require the majority to be the panel color.
      let matches = 0;
      for (let i = 0; i < pixels.length; i += 4) if (color.every((value, channel) => pixels[i + channel] === value) && pixels[i + 3] === 255) matches++;
      return matches > 32;
    });
    assert.equal(await originalCanvas.evaluate(node => node.isConnected), true, 'Theme must apply options to the existing chart');
    assert.equal(await app.evaluate(() => globalThis.__chartSmoke.historyRequests.length), initialHistoryRequests, 'Theme must not reload candle history');
    assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 1, 'Theme must preserve the live subscription');
    await pane().screenshot({ path: path.join(artifacts, `charts-theme-${theme}.png`) });
  }
  await pane().locator('summary').click(); await pane().getByTestId('chart-open-trade').waitFor();
  assert.match(await pane().getByTestId('chart-open-trade').innerText(), /60000.*59000.*61500/);
  assert.equal((await value('chart:open-trades', { symbol: 'BTCUSDT' })).length, 1);
  assert.equal((await value('chart:open-trades', { symbol: 'BTCUSD' })).length, 0);
  assert.equal(await pane().locator('[data-session]').count() > 0, true);
  await app.evaluate(() => globalThis.__chartSmoke.tickNext());
  await pane().getByTestId('chart-status').filter({ hasText: '501' }).waitFor();

  const horizontal = await createDrawing('horizontal', [[0.3, 0.2]]);
  await createDrawing('trend', [[0.2, 0.35], [0.65, 0.58]]);
  await createDrawing('rectangle', [[0.38, 0.38], [0.70, 0.7]]);
  await createDrawing('text', [[0.2, 0.76]]);
  await createDrawing('fib', [[0.22, 0.23], [0.8, 0.82]]);
  assert.equal((await drawings()).length, 5);
  await pane().getByTestId('chart-canvas').screenshot({ path: path.join(artifacts, 'chart-drawings-ru.png') });
  for (const theme of ['day', 'night']) {
    await page.getByTestId('topbar-theme').selectOption(theme);
    await page.waitForFunction(({ theme, id }) => {
      if (document.documentElement.dataset.theme !== theme) return false;
      const line = document.querySelector(`[data-testid="drawing-${id}"] line:last-child`);
      if (!line) return false;
      const probe = document.createElement('span'); probe.style.color = 'var(--color-warning)'; document.body.appendChild(probe);
      const expected = getComputedStyle(probe).color; probe.remove();
      return getComputedStyle(line).stroke === expected;
    }, { theme, id: horizontal.id });
    assert.equal((await drawings()).length, 5, 'Theme must retain persisted drawings');
    assert.equal(await originalCanvas.evaluate(node => node.isConnected), true);
    await pane().getByTestId('chart-canvas').screenshot({ path: path.join(artifacts, `chart-drawings-${theme}.png`) });
  }
  await pane().getByTestId(`drawing-select-${horizontal.id}`).click();
  await pane().getByTestId('chart-canvas').focus(); await page.keyboard.press('ArrowUp');
  await page.waitForFunction(async ({ id, revision }) => {
    const result = await window.desktop.invoke('chart:drawings-list', { provider: 'binance', symbol: 'BTCUSDT' });
    return result.ok && result.value.find(row => row.id === id)?.updatedAt !== revision;
  }, { id: horizontal.id, revision: horizontal.updatedAt });
  let moved = (await drawings()).find(item => item.id === horizontal.id);
  assert.ok(moved.points[0].price > horizontal.points[0].price);
  // Actual SVG pointer drag, in addition to the keyboard-accessible fallback.
  const line = pane().getByTestId(`drawing-${horizontal.id}`).locator('line').last();
  await line.scrollIntoViewIfNeeded(); const lineBox = await line.boundingBox(); assert.ok(lineBox);
  await page.mouse.move(lineBox.x + lineBox.width * 0.5, lineBox.y + lineBox.height / 2); await page.mouse.down();
  await page.mouse.move(lineBox.x + lineBox.width * 0.5 + 15, lineBox.y + lineBox.height / 2 + 20, { steps: 5 }); await page.mouse.up();
  await page.waitForFunction(async ({ id, revision }) => { const r = await window.desktop.invoke('chart:drawings-list', { provider: 'binance', symbol: 'BTCUSDT' }); return r.ok && r.value.find(row => row.id === id)?.updatedAt !== revision; }, { id: horizontal.id, revision: moved.updatedAt });
  moved = (await drawings()).find(item => item.id === horizontal.id);
  assert.notEqual(moved.points[0].price, horizontal.points[0].price);
  assert.deepEqual(await invoke('chart:drawings-delete', { id: horizontal.id, updatedAt: horizontal.updatedAt }), { ok: false, error: 'DRAWING_CONFLICT' });
  await pane().getByTestId('chart-timeframe').selectOption('H1'); await live();
  assert.equal((await drawings()).length, 5); assert.equal(await pane().getByTestId('chart-drawing-list').locator('button').count(), 5);
  await pane().getByTestId('chart-symbol').selectOption('ETHUSDT'); await live(); assert.equal(await pane().getByTestId('chart-drawing-list').locator('button').count(), 0);
  await pane().getByTestId('chart-symbol').selectOption('BTCUSDT'); await live();
  await page.getByTestId('chart-layout-2').click(); await live(1); assert.equal(await pane(1).getByTestId('chart-drawing-list').locator('button').count(), 5);
  await pane().getByTestId(`drawing-select-${horizontal.id}`).click(); await pane().getByTestId('drawing-delete').click();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="chart-drawing-list"]')].every(node => node.querySelectorAll('button').length === 4));
  await page.getByTestId('chart-layout-4').click(); await live(2); await live(3);
  const firstPane = await pane(0).boundingBox(), secondPane = await pane(1).boundingBox();
  assert.ok(secondPane.x > firstPane.x + 100, 'Default desktop layout must show two columns');
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 4);
  for (const [index, frame] of ['M1', 'M5', 'H4', 'D1'].entries()) { await pane(index).getByTestId('chart-timeframe').selectOption(frame); await live(index); }
  await page.screenshot({ path: path.join(artifacts, 'charts-four-ru.png'), fullPage: true });
  const historyBefore = await app.evaluate(() => globalThis.__chartSmoke.historyRequests.length);
  await app.evaluate(() => globalThis.__chartSmoke.closeAll());
  await live(0); await live(1); await live(2); await live(3);
  assert.ok(await app.evaluate(() => globalThis.__chartSmoke.historyRequests.length) > historyBefore, 'Reconnect should repair missed history');
  await page.getByTestId('chart-layout-1').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid^="chart-pane-"]').length === 1);
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 1);
  await pane().getByTestId('chart-provider').selectOption('forex');
  await pane().getByRole('alert').filter({ hasText: ru.chart.errors.API_KEY_REQUIRED }).waitFor();
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 0);
  await navigate(ru, 'settings'); await page.getByTestId('forex-api-key').fill('synthetic-forex-smoke-key'); await page.getByTestId('forex-key-save').click();
  await page.getByTestId('forex-key-status').filter({ hasText: ru.chart.keyStored }).waitFor(); assert.equal(await page.getByTestId('forex-api-key').inputValue(), '');
  assert.deepEqual((await value('chart:context')).settings, { forexApiKeyConfigured: true, forexStub: true });
  await navigate(ru, 'chart'); await live(); await pane().getByTestId('chart-provider').selectOption('forex');
  await pane().getByRole('alert').filter({ hasText: ru.chart.errors.FOREX_NOT_IMPLEMENTED }).waitFor();
  await navigate(ru, 'settings'); await page.getByTestId('forex-key-remove').click(); await page.getByTestId('forex-key-status').filter({ hasText: ru.chart.keyMissing }).waitFor();
  await page.locator('#language:enabled').selectOption('kk'); await navigate(kk, 'chart'); await live(0, kk);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700));
  await page.waitForFunction(() => innerWidth < 1000); assert.equal(await page.locator('main').evaluate(node => node.scrollWidth <= node.clientWidth), true);
  await page.screenshot({ path: path.join(artifacts, 'charts-kk.png') });
  await app.evaluate(() => { globalThis.__chartSmoke.historyFails = true; }); await pane().getByTestId('chart-retry').click();
  await pane().getByRole('alert').filter({ hasText: kk.chart.errors.PROVIDER_UNAVAILABLE }).waitFor();
  await app.evaluate(() => { globalThis.__chartSmoke.historyFails = false; }); await pane().getByTestId('chart-retry').click(); await live(0, kk);
  await page.waitForFunction(() => !document.querySelector('[data-testid="chart-pane-0"] [role="alert"]'));
  assert.deepEqual(await invoke('chart:history', { provider: 'binance', symbol: '../../local', timeframe: 'M1', from: 0, to: 60 }), { ok: false, error: 'VALIDATION_ERROR' });
  assert.deepEqual(await invoke('chart:settings-set', { apiKey: 'x', path: 'not-allowed' }), { ok: false, error: 'VALIDATION_ERROR' });
  await navigate(kk, 'journal'); await page.getByTestId('journal-page').waitFor();
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 0);
  await app.close(); app = null; await launch(kk); assert.equal((await drawings()).length, 4);
  assert.equal(await pane().getByTestId('chart-drawing-list').locator('button').count(), 4);
  await page.reload(); await page.getByRole('heading', { level: 1 }).waitFor(); await navigate(kk, 'chart'); await live(0, kk);
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 1);
  assert.deepEqual(errors, [], 'Renderer should have no uncaught errors');
  console.log('Charts desktop smoke passed: live day/night chart colors without data or subscription reload, six timeframes, 1/2/4 panes, all drawing tools, keyboard/pointer moves, shared persistence and deletion, sessions, trade lines, reconnect/backfill, Forex key/stub, errors/retry, cleanup, RU/KK, responsive layout and restart.');
} catch (error) {
  if (page && !page.isClosed()) { await page.screenshot({ path: path.join(artifacts, 'charts-smoke-failure.png') }); console.error(await page.getByRole('alert').allTextContents()); }
  throw error;
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(path.resolve(userData)), path.resolve(os.tmpdir()), 'Unsafe chart smoke cleanup');
  assert.ok(path.basename(userData).startsWith('traderapp-charts-smoke-'), 'Unsafe chart smoke cleanup');
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
