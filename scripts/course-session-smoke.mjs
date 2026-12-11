import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';

const root = process.cwd();
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-course-'));
const bootstrap = path.join(userData, 'bootstrap.mjs');
await mkdir(path.join(root, '.artifacts'), { recursive: true });
await writeFile(bootstrap, `import { installAnalysisTransport } from ${JSON.stringify(pathToFileURL(path.join(root, 'scripts/fixtures/analysis-transport.mjs')).href)};\ninstallAnalysisTransport();\nawait import(${JSON.stringify(pathToFileURL(path.join(root, 'dist-electron/electron/main.js')).href)});`);
const env = { ...process.env, TRADERAPP_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
let app;
try {
  app = await electron.launch({ args: [bootstrap], cwd: root, env });
  const page = await app.firstWindow(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const navigation = page.getByRole('navigation').first();
  await navigation.getByRole('button', { name: 'Стратегии', exact: true }).click();
  for (const [id, title] of [
    ['smc', 'SMC · структура и ликвидность'], ['ict', 'ICT · время, снятие ликвидности, FVG'],
    ['snr', 'SNR · поддержка, сопротивление, ретест'],
    ['crypto-breakout', 'Крипто · выход из диапазона'], ['crypto-pullback', 'Крипто · откат по тренду'],
  ]) {
    await page.locator(`[data-strategy-id="strategy:template:${id}"]`).click();
    const course = page.getByTestId('strategy-course');
    await course.getByRole('heading', { name: title, exact: true }).waitFor();
    await course.getByRole('tab', { name: '2 · На графике' }).click();
    assert.equal(await course.locator('ol > li').count(), 4);
    if (id === 'ict') await course.getByTestId('course-diagram').screenshot({ path: path.join(root, '.artifacts/course-ict.png') });
    await course.getByRole('tab', { name: '3 · Риск и R' }).click();
    await course.getByRole('heading', { name: '1R — заранее запланированный риск' }).waitFor();
    await course.getByRole('tab', { name: '4 · Практика' }).click();
    await course.getByRole('button', { name: 'Цель вдвое дальше стопа; это не вероятность' }).click();
    assert.match(await course.getByRole('status').innerText(), /Верно/);
  }
  await page.getByTestId('topbar-language').selectOption('kk');
  await page.getByTestId('strategy-course').getByRole('heading', { name: 'Шағын курс', exact: true }).waitFor();
  await page.getByTestId('topbar-language').selectOption('en');
  await page.getByTestId('strategy-course').getByRole('heading', { name: 'Mini course', exact: true }).waitFor();
  await page.getByTestId('topbar-language').selectOption('ru');
  const created = await page.evaluate(() => window.desktop.invoke('strategies:create', {
    name: 'Course test custom', description: '', markets: [], timeframes: [],
    rules: [{ text: 'Wait for the close', group: 'entryTrigger', required: true }],
  }));
  assert.equal(created.ok, true);
  await navigation.getByRole('button', { name: 'Обзор', exact: true }).click();
  await navigation.getByRole('button', { name: 'Стратегии', exact: true }).click();
  await page.locator(`[data-strategy-id="${created.value.strategy.id}"]`).click();
  const custom = page.getByTestId('strategy-course');
  await custom.getByRole('heading', { name: 'Моя стратегия · от идеи к правилам' }).waitFor();
  await custom.getByRole('tab', { name: '1 · Идея' }).focus();
  await page.keyboard.press('End');
  await custom.getByText('Wait for the close', { exact: true }).waitFor();
  assert.equal(await custom.getByRole('tab', { name: '4 · Практика' }).getAttribute('aria-selected'), 'true');

  // UTC fixed instant; the header must use saved UTC+5, independently of host TZ.
  await page.clock.setFixedTime(new Date('2026-10-20T08:00:00Z'));
  await navigation.getByRole('button', { name: 'Настройки', exact: true }).click();
  const settings = page.getByTestId('archive-session-settings');
  await settings.locator('#session-utc-offset').fill('300');
  for (const [name, start, end] of [['asia', '05:00', '13:00'], ['london', '13:00', '18:00'], ['newYork', '17:00', '02:00']]) {
    await settings.locator(`#session-${name}-enabled`).check();
    await settings.locator(`#session-${name}-start`).fill(start);
    await settings.locator(`#session-${name}-end`).fill(end);
  }
  await settings.getByTestId('session-save').click();
  const clock = page.getByTestId('session-clock');
  await page.waitForFunction(() => document.querySelector('[data-testid="session-clock"] time')?.textContent === '13:00:00');
  await clock.locator('[data-session="london"]').waitFor();
  await clock.locator('[data-session="asia"]').waitFor({ state: 'detached' });
  assert.equal(await clock.locator('[data-session="asia"]').count(), 0, 'Exclusive end must remove Asia immediately on save');
  assert.match(await clock.innerText(), /13:00:00/);
  assert.match(await clock.innerText(), /UTC\+05:00/);
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00Z'));
  await clock.locator('[data-session="newYork"]').waitFor();
  assert.equal(await clock.locator('[data-session]').count(), 2, 'Both overlapping sessions must be shown');
  await page.clock.setFixedTime(new Date('2026-10-20T13:00:00Z'));
  await clock.locator('[data-session="london"]').waitFor({ state: 'detached' });
  assert.equal(await clock.locator('[data-session]').count(), 1);
  await page.clock.setFixedTime(new Date('2026-10-20T21:00:00Z'));
  await clock.locator('[data-session="newYork"]').waitFor({ state: 'detached' });
  assert.equal(await clock.locator('[data-session]').count(), 0, 'Overnight end is exclusive');
  await clock.screenshot({ path: path.join(root, '.artifacts/session-clock.png') });
  assert.deepEqual(errors, []);
  console.log('Course/session smoke passed: five template courses, custom rules, diagrams, quiz, keyboard tabs, ru/kk/en, immediate saved hours, UTC+5 clock, transitions/overlap/overnight.');
} finally { await app?.close(); }
