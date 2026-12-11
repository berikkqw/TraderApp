import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE;
// Set VITE_DEV_SERVER_URL when checking an already running Vite dev server.
let app;
const errors = [];

async function launch() {
  app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 30000 });
  const page = await app.firstWindow();
  page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('heading', { level: 1 }).waitFor();
  return page;
}

try {
  await mkdir(artifacts, { recursive: true });
  let page = await launch();
  assert.equal(await page.getByRole('navigation').getByRole('button').count(), 5);
  for (const destination of ['dashboard','analysis','dailyPlan','journal','settings']) {
    await page.locator('[data-destination=' + destination + ']').click();
    await page.locator('main[data-page=' + destination + ']').waitFor();
    await page.getByRole('heading', { level: 1 }).waitFor();
    if (destination !== 'settings') {
      for (let i = 0; i < 3; i++) {
        await page.getByTestId('workspace-section-tabs').getByRole('button').nth(i).click();
        await page.getByRole('heading', { level: 1 }).waitFor();
      }
      await page.getByTestId('workspace-section-tabs').getByRole('button').first().click();
    }
    await page.screenshot({ path: path.join(artifacts, 'report-' + destination + '.png') });
  }
  await page.getByRole('navigation').getByRole('button', { name: ru.navigation.settings, exact: true }).click();
  await page.locator('#language:enabled').waitFor();
  assert.equal(await page.locator('#language').inputValue(), 'ru');
  await page.screenshot({ path: path.join(artifacts, 'settings-ru.png') });
  await page.locator('#language').selectOption('kk');
  await page.getByRole('heading', { level: 1, name: kk.navigation.settings, exact: true }).waitFor();
  await page.locator('#language:enabled').waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), 'kk');
  assert.deepEqual(await page.evaluate(() => window.desktop.invoke('settings:get', undefined)), { language: 'kk', theme: 'night' });
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  assert.equal(await page.evaluate(() => typeof window.process), 'undefined');
  for (const request of [null, { key: 'language', value: 'fr' }]) {
    assert.equal(await page.evaluate(async payload => {
      try { await window.desktop.invoke('settings:set', payload); return false; } catch { return true; }
    }, request), true);
  }
  assert.equal(await page.evaluate(async () => {
    try { await window.desktop.invoke('unregistered:channel', undefined); return false; } catch { return true; }
  }), true);
  await page.screenshot({ path: path.join(artifacts, 'settings-kk.png') });
  await app.close();
  app = undefined;
  page = await launch();
  await page.getByRole('navigation').getByRole('button', { name: kk.navigation.settings, exact: true }).click();
  await page.locator('#language:enabled').waitFor();
  assert.equal(await page.locator('#language').inputValue(), 'kk');
  await page.locator('#language').selectOption('ru');
  await page.getByRole('heading', { level: 1, name: ru.navigation.settings, exact: true }).waitFor();
  assert.deepEqual(errors, [], 'Renderer should have no uncaught errors');
  console.log('Desktop report smoke passed: 5 primary destinations, RU/KK switching, SQLite persistence across restart, IPC validation, renderer isolation.');
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(userData), os.tmpdir());
  assert.ok(path.basename(userData).startsWith('traderapp-smoke-'));
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}


