import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';
import { openDatabase } from '../dist-electron/electron/db.js';
import { createAccount } from '../dist-electron/electron/accounts.js';
import { saveDailyPlan } from '../dist-electron/electron/trade-plans.js';

// All records and market candles below are synthetic, isolated test fixtures.
// This never opens the user's real database or connects to a broker.
const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-design-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const shellRu = JSON.parse(await readFile(path.join(root, 'src/i18n/designShell.ru.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE;
delete env.VITE_DEV_SERVER_URL;
const bootstrap = path.join(userData, 'design-bootstrap.mjs');
const errors = [];
let app, page, accountId, otherAccountId;
const invoke = (channel, request) => page.evaluate(({ channel, request }) => window.desktop.invoke(channel, request), { channel, request });
const value = async (channel, request) => {
  const result = await invoke(channel, request);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.value;
};
const navigate = async (language, key) => {
  const primary = ({dashboard:'dashboard',accounts:'dashboard',analysis:'analysis',chart:'analysis',markets:'analysis',dailyPlan:'dailyPlan',strategies:'dailyPlan',lotCalculator:'dailyPlan',journal:'journal',calendar:'journal',archive:'journal',settings:'settings'})[key];
  await page.locator('[data-destination="'+primary+'"]').click();
  if(key!==primary) await page.getByTestId('workspace-section-tabs').getByRole('button',{name:language.navigation[key],exact:true}).click();
};
const paint = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function noOverflow(label) {
  await paint();
  const sizes = await page.evaluate(() => ({ body: document.body.scrollWidth, viewport: innerWidth, main: document.querySelector('main').scrollWidth, mainWidth: document.querySelector('main').clientWidth }));
  assert.ok(sizes.body <= sizes.viewport + 1 && sizes.main <= sizes.mainWidth + 1, `${label}: horizontal overflow ${JSON.stringify(sizes)}`);
}
async function theme(choice, resolved = choice) {
  await page.locator('#topbar-theme:enabled').selectOption(choice);
  await page.waitForFunction(({ choice, resolved }) => document.documentElement.dataset.themePreference === choice && document.documentElement.dataset.theme === resolved && !document.querySelector('#topbar-theme')?.disabled, { choice, resolved });
  await paint();
  assert.equal((await invoke('settings:get')).theme, choice);
}
async function dashboard(language = ru) {
  await navigate(language, 'dashboard');
  await page.getByTestId('dashboard-page').waitFor();
  await page.getByTestId('dashboard-loading').waitFor({ state: 'hidden' });
  await page.getByTestId('dashboard-total-pnl').waitFor();
}
async function launch(language = ru) {
  app = await electron.launch({ args: [bootstrap], cwd: root, env, timeout: 30_000 });
  page = await app.firstWindow();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.getByRole('heading', { level: 1, name: language.navigation.dashboard, exact: true }).waitFor();
  await page.locator('#topbar-theme:enabled').waitFor();
  await page.getByTestId('topbar-account').selectOption(accountId);
  await dashboard(language);
}
async function capture(name) {
  await page.locator('main').evaluate(node => { node.scrollTop = 0; });
  // Let the intentional 450ms KPI count-up settle before a visual baseline.
  await page.waitForTimeout(500);
  await paint();
  await page.screenshot({ path: path.join(artifacts, name) });
}

try {
  await mkdir(artifacts, { recursive: true });
  await writeFile(bootstrap, `import { installAnalysisTransport } from ${JSON.stringify(pathToFileURL(path.join(root, 'scripts/fixtures/analysis-transport.mjs')).href)};\ninstallAnalysisTransport();\nawait import(${JSON.stringify(pathToFileURL(path.join(root, 'dist-electron/electron/main.js')).href)});\n`);
  const db = openDatabase(path.join(userData, 'traderapp.sqlite'));
  try {
    accountId = createAccount(db, { name: 'PRISM · Trading desk', broker: 'Manual fixture', type: 'real', currency: 'USD', startingBalanceMinor: 2_500_000 }).account.id;
    otherAccountId = createAccount(db, { name: 'PRISM · Practice', broker: '', type: 'demo', currency: 'EUR', startingBalanceMinor: 1_000_000 }).account.id;
    const now = Date.now(), day = 86_400_000;
    const insert = db.prepare(`INSERT INTO trades(id,account_id,strategy_id,symbol,side,status,volume,entry_price,stop_loss,take_profit,exit_price,pnl_minor,initial_risk_minor,opened_at,closed_at,source,note,setup,is_planned,compliance_flags_json,needs_review,created_at,updated_at)
      VALUES (?,?,?,?,?,'closed',0.2,1.1000,1.0950,1.1100,1.1050,?,10000,?,?,'manual','Synthetic design fixture','Waited for structure confirmation',?,?,0,?,?)`);
    const pnl = [18000, -9500, 22000, 14000, 0, -7000, 26000, 17000];
    const strategies = ['strategy:template:smc', 'strategy:template:ict', 'strategy:template:snr'];
    const mistakes = db.prepare('SELECT id FROM mistakes ORDER BY code LIMIT 3').all();
    for (let index = 0; index < 60; index++) {
      const closed = new Date(now - (59 - index) * day - 60_000).toISOString();
      const opened = new Date(new Date(closed).getTime() - 20 * 60_000).toISOString();
      const id = `design-trade-${index}`;
      const planned = index % 6 !== 0;
      insert.run(id, accountId, strategies[index % 3], index % 4 ? 'EURUSD' : 'GBPUSD', index % 5 ? 'buy' : 'sell', pnl[index % pnl.length], opened, closed, Number(planned), planned ? '[]' : '["UNPLANNED_TRADE"]', opened, closed);
      if (pnl[index % pnl.length] < 0) db.prepare('INSERT INTO trade_mistakes(trade_id,mistake_id,created_at) VALUES (?,?,?)').run(id, mistakes[index % mistakes.length].id, closed);
      if (index % 7 === 0) db.prepare(`INSERT INTO trade_rule_checks(id,trade_id,rule_text,is_checked,is_required,created_at,updated_at) VALUES (?,?,'Wait for the planned trigger',0,1,?,?)`).run(`design-check-${index}`, id, opened, closed);
    }
    const latest = new Date(now - 30_000).toISOString();
    insert.run('design-other-currency', otherAccountId, strategies[1], 'EURUSD', 'buy', 5000, latest, latest, 1, '[]', latest, latest);
    const today = new Date(now);
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    saveDailyPlan(db, { accountId, date, biases: [], maxTrades: 4, maxLossMinor: 40000, strategyIds: [strategies[0]], news: [], notes: 'Сначала план и подтверждение, затем сделка. Тәртіп — басты басымдық.' });
  } finally { db.close(); }

  await launch();
  await page.getByTestId('workspace-section-tabs').getByRole('button', { name: ru.navigation.accounts, exact: true }).click();
  await page.getByRole('heading', { level: 1, name: ru.navigation.accounts, exact: true }).waitFor();
  await page.getByTestId('workspace-section-tabs').getByRole('button', { name: ru.navigation.dashboard, exact: true }).click();
  await dashboard();
  assert.match(page.url(), /^file:/, 'Smoke must load the bundled production renderer');
  assert.equal(await page.getByRole('navigation').getByRole('button').count(), 5);
  await page.locator('.workspace-page-heading .compact-info button').hover();
  await page.getByRole('tooltip').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('tooltip').waitFor({state:'hidden'});

  assert.equal(await page.locator('html').getAttribute('data-theme'), 'night');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(8, 9, 11)');
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  assert.equal(await page.evaluate(() => typeof window.process), 'undefined');

  for (const range of ['today', '7d', '30d', 'all']) {
    await page.getByTestId('topbar-range').getByRole('button', { name: shellRu.ranges[range], exact: true }).click();
    await page.getByTestId('dashboard-loading').waitFor({ state: 'hidden' });
    const result = await value('dashboard:snapshot', { accountId, range });
    const expected = new Intl.NumberFormat('ru', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(result.currencies[0].totalPnlMinor / 100);
    await page.getByTestId('dashboard-total-pnl').filter({ hasText: expected }).waitFor();
    assert.ok(result.tradeCount > 0, `${range} fixture should contain trades`);
    if (range === 'all') assert.equal(result.tradeCount, 60);
  }
  await page.getByTestId('topbar-range').getByRole('button', { name: shellRu.ranges['30d'], exact: true }).click();
  await page.getByTestId('dashboard-loading').waitFor({ state: 'hidden' });
  assert.ok(await page.locator('.recharts-surface').count() >= 4, 'Dashboard should render its four data charts alongside SVG donuts and gauge');
  assert.ok(await page.getByTestId('dashboard-recent-trades').getByRole('button').count() > 0);
  await noOverflow('Night dashboard at 1280');
  await capture('design-dashboard-night-ru.png');
  await page.locator('main').evaluate(node => { node.scrollTop = Math.floor(node.scrollHeight / 2); });
  await page.screenshot({ path: path.join(artifacts, 'design-dashboard-night-detail.png') });
  await theme('day');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(247, 247, 245)');
  await capture('design-dashboard-day-ru.png');
  await page.locator('main').evaluate(node => { node.scrollTop = node.scrollHeight; });
  await page.screenshot({ path: path.join(artifacts, 'design-dashboard-day-feed.png') });
  await page.getByTestId('topbar-account').selectOption('');
  await page.getByTestId('journal-dashboard').waitFor({state:'hidden'});
  assert.ok(await page.getByTestId('all-accounts').locator('[data-testid^="overview-account-"]').count() >= 2, 'All accounts are separate cards, not a combined currency P&L');
  await page.getByTestId('topbar-account').selectOption(accountId);

  await theme('night');
  await navigate(ru, 'journal');
  await page.locator('.journal-table tbody tr').first().waitFor();
  assert.equal(await page.locator('.journal-table tbody tr').count(), 10);
  await capture('journal-reference-table.png');
  await page.getByRole('button', {name:'Графики сделок',exact:true}).click();
  assert.equal(await page.locator('.journal-trade-card').count(), 10);
  await capture('journal-reference-gallery.png');
  await page.locator('.journal-trade-card').first().click();
  await page.getByTestId('archive-page').waitFor();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await navigate(ru, 'calendar');
  await page.locator('.calendar-trade-preview').first().waitFor();
  await capture('journal-reference-calendar.png');

  const pageIds = { markets: 'markets-page', journal: 'journal-page', strategies: 'strategies-page', calendar: 'calendar-page', archive: 'archive-page', chart: 'chart-page', dailyPlan: 'daily-plan-page', analysis: 'signal-card', accounts: 'account-hub', lotCalculator: 'lot-calculator-page' };
  for (const selectedTheme of ['night', 'day']) {
    await theme(selectedTheme);
    for (const key of Object.keys(ru.navigation)) {
      await navigate(ru, key);
      await page.getByRole('heading', { level: 1, name: ru.navigation[key], exact: true }).waitFor();
      if (pageIds[key]) await page.getByTestId(pageIds[key]).waitFor();
      if (key === 'settings') await page.locator('#language:enabled').waitFor();
      if (key === 'chart') await page.getByTestId('chart-status').filter({ hasText: ru.chart.status.live }).waitFor();
      if (key === 'analysis') {
        await page.locator('[data-testid=signal-card][data-asof]').first().waitFor({timeout:60000});
        for(const tool of ['sound','archive','history','help','models']) {
          await page.getByTestId('analysis-tool-'+tool).click();
          await page.getByRole('dialog').waitFor();
          if(tool==='archive') await page.getByTestId('signal-archive').locator('button[type=submit]').waitFor();
          await page.keyboard.press('Escape');
          await page.getByRole('dialog').waitFor({state:'hidden'});
          assert.equal(await page.getByTestId('analysis-tool-'+tool).evaluate(n=>n===document.activeElement),true);
        }
      }
      await noOverflow(`${selectedTheme} ${key} at 1280`);
      if (['analysis', 'accounts', 'strategies'].includes(key)) await capture(`workspace-${key}-${selectedTheme}.png`);
    }
  }

  // Settings dialogs are mounted inside a hover-lift card in React, but their
  // DOM overlay must cover the viewport instead of that transformed ancestor.
  await navigate(ru, 'settings');
  await page.getByTestId('mistake-create').waitFor();
  await page.getByTestId('mistake-create').hover();
  await page.getByTestId('mistake-create').click();
  await page.getByTestId('mistake-editor').waitFor();
  const overlay = await page.getByTestId('mistake-editor').evaluate(node => {
    const rect = node.parentElement.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, viewportWidth: innerWidth, viewportHeight: innerHeight, outsideCard: node.closest('.prism-card') === null };
  });
  assert.equal(overlay.outsideCard, true, 'Modal must portal outside a transformed card');
  assert.ok(Math.abs(overlay.x) < 1 && Math.abs(overlay.y) < 1 && Math.abs(overlay.width - overlay.viewportWidth) < 1 && Math.abs(overlay.height - overlay.viewportHeight) < 1, `Modal backdrop must cover the viewport: ${JSON.stringify(overlay)}`);
  assert.equal(await page.locator('#mistake-name-ru').evaluate(node => document.activeElement === node), true);
  await page.screenshot({ path: path.join(artifacts, 'design-settings-modal-day.png') });
  await page.keyboard.press('Escape');
  await page.getByTestId('mistake-editor').waitFor({ state: 'hidden' });
  assert.equal(await page.getByTestId('mistake-create').evaluate(node => document.activeElement === node), true, 'Escape restores focus to the Settings trigger');

  await navigate(ru, 'chart');
  await page.getByTestId('chart-status').filter({ hasText: ru.chart.status.live }).waitFor();
  const historyRequests = await app.evaluate(() => globalThis.__chartSmoke.historyRequests.length);
  const sockets = await app.evaluate(() => globalThis.__chartSmoke.sockets.length);
  await theme('night');
  await capture('design-chart-night.png');
  await theme('day');
  await capture('design-chart-day.png');
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.historyRequests.length), historyRequests, 'Theme switch must not reload candle history');
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.sockets.length), sockets, 'Theme switch must retain the market stream');

  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await theme('system', 'day');
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'night');
  assert.equal((await invoke('settings:get')).theme, 'system');
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'day');
  await theme('day');
  await page.getByTestId('topbar-language').selectOption('kk');
  await page.waitForFunction(() => document.documentElement.lang === 'kk');
  await dashboard(kk);
  await page.locator('main').hover();
  const dock=page.getByTestId('app-dock');
  await dock.locator('button').first().hover();
  assert.equal(await dock.locator('.dock-tooltip').first().evaluate(n=>getComputedStyle(n).visibility),'visible');
  const dockBox=await dock.boundingBox();
  assert.ok(dockBox.y>600,'Dock should sit at bottom');
  await dock.locator('button').first().focus();
  assert.equal(await dock.locator('button').first().evaluate(n=>n===document.activeElement),true);
  await noOverflow('Auto-hidden sidebar');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700));
  await page.waitForFunction(() => innerWidth < 1000);
  await noOverflow('Day dashboard at 900');
  await capture('design-dashboard-day-kk-900.png');
  for (const key of Object.keys(kk.navigation)) {
    await navigate(kk, key);
    await page.getByRole('heading', { level: 1, name: kk.navigation[key], exact: true }).waitFor();
    if (pageIds[key]) await page.getByTestId(pageIds[key]).waitFor();
    await noOverflow(`KK ${key} at 900`);
  }

  await app.close(); app = null;
  await launch(kk);
  await page.getByTestId('app-dock').waitFor();
  assert.deepEqual(await invoke('settings:get'), { language: 'kk', theme: 'day' });
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'day');
  const startup = await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    return { background: window.getBackgroundColor() };
  });
  assert.equal(startup.background.toLowerCase(), '#f7f7f5');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(247, 247, 245)');
  assert.deepEqual(errors, [], 'Restyled pages should not report uncaught renderer/CSP errors');
  console.log('Workspace design smoke passed: real SQLite dashboard/range/currency data, all 12 modules in Night/Day, chart theme switches without reloading data, System media changes, RU/KK, bottom dock hover/focus and section navigation, 1280/900 layouts, and persisted Day startup.');
} catch (error) {
  if (page && !page.isClosed()) {
    await page.screenshot({ path: path.join(artifacts, 'design-smoke-failure.png') });
    console.error(await page.getByRole('alert').allTextContents());
    console.error(errors);
  }
  throw error;
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(path.resolve(userData)), path.resolve(os.tmpdir()), 'Unsafe cleanup');
  assert.ok(path.basename(userData).startsWith('traderapp-design-smoke-'), 'Unsafe cleanup');
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}




