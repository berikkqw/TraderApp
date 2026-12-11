import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const scratch = await mkdtemp(path.join(os.tmpdir(), 'traderapp-gallery-'));
const labels = JSON.parse(await readFile(path.join(root, 'src/i18n/ui.ru.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: scratch, VITE_DEV_SERVER_URL: 'http://127.0.0.1:5173/design' };
delete env.ELECTRON_RUN_AS_NODE;
let vite, app, page;
const errors = [];
try {
  await new Promise((resolve, reject) => { const probe = net.createServer(); probe.once('error', reject); probe.listen(5173, '127.0.0.1', () => probe.close(resolve)); });
  vite = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--strictPort'], { cwd: root, windowsHide: true, stdio: 'ignore' });
  await new Promise((resolve, reject) => {
    const start = Date.now(); const check = async () => { try { const response = await fetch('http://127.0.0.1:5173/design'); if (response.ok) return resolve(); } catch { /* Startup polling, bounded below. */ } if (Date.now() - start > 30000) return reject(new Error('Vite startup timeout')); setTimeout(check, 100); }; void check();
  });
  app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 30000 });
  page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1600, 1000));
  await page.getByTestId('design-page').waitFor(); await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.evaluate(() => document.fonts.check('12px "Inter Variable"') && document.fonts.check('12px "JetBrains Mono Variable"')), true);
  for (const theme of ['night', 'day']) {
    const gallery = page.getByTestId(`design-${theme}`);
    const table = gallery.getByTestId('design-table');
    assert.ok(await table.locator('tbody tr').count() < 40, '620 rows must be windowed');
    await table.getByRole('button', { name: '№', exact: true }).click();
    await table.getByRole('button', { name: '№', exact: true }).click();
    assert.equal(await table.locator('tbody tr:not([aria-hidden]) td').first().innerText(), '620');
    await table.evaluate(node => { node.parentElement.scrollTop = node.parentElement.scrollHeight; });
    await page.waitForFunction(theme => [...document.querySelectorAll(`[data-testid="design-${theme}"] [data-testid="design-table"] tbody tr:not([aria-hidden])`)].some(row => row.cells[0]?.textContent === '1'), theme);
    const open = gallery.getByRole('button', { name: labels.modal, exact: true }); await open.click();
    const modal = page.getByRole('dialog'); await modal.waitFor();
    assert.equal(await modal.evaluate(node => Boolean(node.closest('.prism-card'))), false);
    assert.equal(await modal.evaluate(node => node.parentElement.dataset.theme), theme);
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    assert.equal(await modal.evaluate(node => node.contains(document.activeElement)), true);
    await page.keyboard.press('Escape'); await modal.waitFor({ state: 'hidden' });
    assert.equal(await open.evaluate(node => node === document.activeElement), true);
    const ratio = await gallery.evaluate(node => {
      const style = getComputedStyle(node);
      const luminance = color => { const v = color.match(/[\d.]+/g).slice(0,3).map(Number).map(n => { const x = n / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const sample = document.createElement('span'); node.append(sample); sample.style.color = 'var(--color-secondary)';
      const foreground = luminance(getComputedStyle(sample).color), background = luminance(style.backgroundColor); sample.remove();
      return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
    });
    assert.ok(ratio >= 4.5, `${theme} secondary-text contrast ${ratio}`);
  }
  await page.locator('main').evaluate(node => { node.scrollTop = 0; });
  await mkdir(path.join(root, '.artifacts'), { recursive: true });
  await page.screenshot({ path: path.join(root, '.artifacts/design-gallery.png') });
  assert.deepEqual(errors, []);
  console.log('Design gallery passed: both scoped themes, local fonts, 620-row virtualization/sorting/scrolling, portal theme/focus/Escape, contrast, and reduced-motion view.');
} finally {
  if (app) await app.close();
  if (vite) vite.kill();
  assert.equal(path.dirname(path.resolve(scratch)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(scratch).startsWith('traderapp-gallery-'));
  await rm(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
