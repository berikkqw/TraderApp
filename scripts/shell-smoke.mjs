import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-shell-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const shell = JSON.parse(await readFile(path.join(root, 'src/i18n/shellRefresh.ru.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE;
const errors = [];
let app, page, vite;
try {
  if (process.env.TRADERAPP_SHELL_DEV === '1') {
    env.VITE_DEV_SERVER_URL = 'http://127.0.0.1:5173';
    vite = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--strictPort'], { cwd: root, windowsHide: true, stdio: 'ignore' });
    await new Promise((resolve, reject) => {
      const start = Date.now();
      const check = async () => {
        try { if ((await fetch(env.VITE_DEV_SERVER_URL)).ok) return resolve(); } catch { /* Startup only. */ }
        if (Date.now() - start > 30_000) return reject(new Error('Vite startup timed out'));
        setTimeout(check, 100);
      };
      void check();
    });
  }
  app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 30_000 });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('heading', { level: 1, name: ru.navigation.dashboard, exact: true }).waitFor();
  await page.locator('#topbar-theme:enabled').waitFor();
  const menu = page.getByTestId('app-sidebar');
  const main = page.locator('main');
  const nav = page.getByRole('navigation');
  await main.hover();
  assert.equal(await menu.getAttribute('data-autohide'), 'true');
  assert.equal(await menu.getAttribute('data-collapsed'), 'true');
  assert.equal(await nav.getByRole('button').count(), 11);
  const contentWidth = await main.evaluate(node => node.clientWidth);
  await nav.getByRole('button', { name: ru.navigation.dashboard, exact: true }).hover();
  await page.waitForFunction(() => document.querySelector('[data-testid="app-sidebar"]').dataset.collapsed === 'false');
  await page.getByText(shell.groups.planning, { exact: true }).waitFor();
  assert.ok((await menu.boundingBox()).width >= 220, 'Expanded menu must show its labels');
  assert.equal(await main.evaluate(node => node.clientWidth), contentWidth, 'Hover must not resize the workspace');
  await main.hover();
  await page.waitForFunction(() => document.querySelector('[data-testid="app-sidebar"]').dataset.collapsed === 'true');
  await nav.getByRole('button', { name: ru.navigation.dashboard, exact: true }).focus();
  await page.waitForFunction(() => document.querySelector('[data-testid="app-sidebar"]').dataset.collapsed === 'false');
  await page.keyboard.press('Escape');
  assert.equal(await main.evaluate(node => node === document.activeElement), true);
  assert.equal(await menu.getAttribute('data-collapsed'), 'true');
  await page.getByTestId('sidebar-collapse').click();
  await main.hover();
  assert.equal(await menu.getAttribute('data-autohide'), 'false');
  assert.equal(await menu.getAttribute('data-collapsed'), 'false');
  await page.reload();
  await page.getByRole('heading', { level: 1, name: ru.navigation.dashboard, exact: true }).waitFor();
  await page.getByTestId('dashboard-page').waitFor();
  await page.getByTestId('dashboard-loading').waitFor({ state: 'hidden' });
  assert.equal(await menu.getAttribute('data-autohide'), 'false', 'Pinned preference must survive a reload');
  assert.ok((await menu.boundingBox()).width >= 220, 'Pinned menu must remain expanded');
  await mkdir(artifacts, { recursive: true });
  for (const theme of ['night', 'day']) {
    await page.getByTestId('topbar-theme').selectOption(theme);
    await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, theme);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(artifacts, `workspace-${theme}.png`) });
  }
  await page.getByTestId('sidebar-collapse').click();
  await main.hover();
  assert.equal(await menu.getAttribute('data-collapsed'), 'true');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700));
  await page.getByTestId('topbar-language').selectOption('kk');
  await page.waitForFunction(() => document.documentElement.lang === 'kk');
  await page.screenshot({ path: path.join(artifacts, 'workspace-compact-kk.png') });
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth && document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth), true, 'Compact workspace must not overflow horizontally');
  assert.deepEqual(errors, []);
  console.log('Shell smoke passed: hover auto-hide, overlay without layout shift, keyboard focus/Escape, pin persistence, Night/Day, RU/KK, compact layout.');
} catch (error) {
  console.error(errors);
  if (page && !page.isClosed()) {
    await mkdir(artifacts, { recursive: true });
    await page.screenshot({ path: path.join(artifacts, 'shell-smoke-failure.png') });
  }
  throw error;
} finally {
  if (app) await app.close();
  if (vite) vite.kill();
  assert.equal(path.dirname(path.resolve(userData)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(userData).startsWith('traderapp-shell-'));
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
