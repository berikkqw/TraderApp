import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';
const root = process.cwd();
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-watchlist-'));
const bootstrap = path.join(userData, 'bootstrap.mjs');
await writeFile(bootstrap, `import { installAnalysisTransport } from ${JSON.stringify(pathToFileURL(path.join(root, 'scripts/fixtures/analysis-transport.mjs')).href)};\ninstallAnalysisTransport();\nawait import(${JSON.stringify(pathToFileURL(path.join(root, 'dist-electron/electron/main.js')).href)});`);
const env = { ...process.env, TRADERAPP_USER_DATA: userData }; delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
let app;
try {
  app = await electron.launch({ args: [bootstrap], cwd: root, env });
  const page = await app.firstWindow(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('navigation').getByRole('button', { name: 'Анализ', exact: true }).click();
  await page.getByRole('heading', { name: 'Карточки рынков' }).waitFor();
  await page.locator('.watch-card').waitFor();
  await page.getByRole('button', { name: 'Подробности ↻', exact: true }).click();
  await page.locator('.watch-back').waitFor();
  await page.getByRole('button', { name: 'Лицевая сторона ↻', exact: true }).click();
  await page.getByRole('button', { name: 'Удалить', exact: true }).click();
  assert.equal(await page.locator('.watch-card').count(), 0);
  await page.getByRole('button', { name: 'Добавить карточку', exact: true }).click();
  assert.equal(await page.locator('.watch-card').count(), 1);
  await page.reload();
  await page.getByRole('navigation').getByRole('button', { name: 'Анализ', exact: true }).click();
  await page.locator('.watch-card').waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="signal-card"]')?.getAttribute('data-asof'));
  // Observe real audio oscillator scheduling without changing app code or signals.
  await page.evaluate(() => {
    window.__soundCount = 0;
    const original = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () { window.__soundContext = this; window.__soundCount++; return original.call(this); };
  });
  await page.getByRole('button', { name: 'Включить или выключить звук сигнала', exact: true }).click();
  await page.waitForFunction(() => window.__soundCount === 4);
  await page.waitForFunction(() => window.__soundContext.currentTime > 2.1);
  const baseline = await page.locator('[data-testid="signal-card"]').getAttribute('data-asof');
  const sockets = await app.evaluate(() => globalThis.__chartSmoke.activeCount());
  await page.getByRole('navigation').getByRole('button', { name: 'Обзор', exact: true }).click();
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), sockets, 'Navigation must not unsubscribe');
  // Advance renderer clock to the next synthetic close; prices remain mocked.
  await page.clock.setFixedTime(new Date((Number(baseline) + 9 * 900 + 5) * 1000));
  const lastTime = await app.evaluate(() => globalThis.__chartSmoke.nextClosedBos());
  await page.waitForFunction(time => document.querySelector('[data-testid="signal-card"]')?.getAttribute('data-asof') === String(time), lastTime);
  // A raw HTF BOS cannot replace the lower-timeframe confirmation sequence.
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.signal-toast').count(), 0);
  assert.equal(await page.evaluate(() => window.__soundCount), 4);
  await app.evaluate(() => globalThis.__chartSmoke.nextClosedBos());
  await page.getByRole('navigation').getByRole('button', { name: 'Анализ', exact: true }).click();
  assert.equal(await page.evaluate(() => window.__soundCount), 4, 'Filtered and duplicate closes must stay silent');
  await page.locator('[data-testid="signal-card"]').screenshot({ path: path.join(root, '.artifacts', 'analysis-compact.png') });
  await page.getByRole('button', { name: 'Подробности ↻', exact: true }).click();
  await page.locator('[data-testid="signal-card"]').screenshot({ path: path.join(root, '.artifacts', 'analysis-details.png'), animations: 'disabled' });
  assert.deepEqual(errors, []);
  console.log('Watchlist smoke passed: flip, add/remove, persistence, retained subscriptions, raw BOS silence, duplicate suppression.');
} finally { await app?.close(); }
