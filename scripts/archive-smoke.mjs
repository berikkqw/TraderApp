import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
import { openDatabase } from '../dist-electron/electron/db.js';
import { createAccount } from '../dist-electron/electron/accounts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-archive-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData }; delete env.ELECTRON_RUN_AS_NODE;
const filters = { accountId: null, strategyId: null, symbol: null, session: null, result: null, mistakeId: null, dateFrom: null, dateTo: null };
const query = { filters, sortBy: 'date', sortDirection: 'desc', page: 1, pageSize: 25, trendPeriod: 'week' };
let app, page, manualId, brokerId, eurId, fomoId;
const errors = [];
const invoke = (channel, request) => page.evaluate(({ channel, request }) => window.desktop.invoke(channel, request), { channel, request });
async function value(channel, request) { const result = await invoke(channel, request); assert.equal(result.ok, true, JSON.stringify(result)); return result.value; }
const navigate = async (language,key) => {
  const primary=({dashboard:'dashboard',accounts:'dashboard',riskDesk:'dashboard',analysis:'analysis',chart:'analysis',markets:'analysis',dailyPlan:'dailyPlan',strategies:'dailyPlan',lotCalculator:'dailyPlan',journal:'journal',calendar:'journal',archive:'journal',settings:'settings'})[key];
  await page.locator(`[data-destination="${primary}"]`).click();
  if(key!==primary)await page.getByTestId('workspace-section-tabs').getByRole('button',{name:language.navigation[key],exact:true}).click();
};
const detail = id => value('archive:get', { id });
const balance = async id => (await invoke('accounts:get', { id })).account.currentBalanceMinor;
async function ready(count) {
  await page.waitForFunction(count => document.querySelector('[data-testid="archive-summary-tradeCount"]')?.textContent === String(count) && !document.querySelector('[data-testid="archive-export"]')?.disabled, count);
}
async function launch(language = ru) {
  const packaged=process.argv.includes('--packaged');
  app = await electron.launch({ ...(packaged?{executablePath:path.join(root,'release','win-unpacked','TraderApp.exe')}:{}),args: packaged?[]:['.'], cwd: root, env, timeout: 30000 }); page = await app.firstWindow();
  if(packaged)assert.equal(await app.evaluate(({app})=>app.getVersion()),JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version);
  page.on('pageerror', error => errors.push(error.message)); await page.getByRole('heading', { level: 1 }).waitFor();
  await navigate(language, 'archive'); await page.getByTestId('archive-page').waitFor();
  await page.getByRole('button', {name:language===kk?'Кесте':'Таблица',exact:true}).click();
}
async function open(id) { await page.locator(`[data-trade-id="${id}"]`).getByTestId('archive-open-detail').click(); await page.getByTestId('archive-detail-entry').waitFor(); }
async function close(language = ru) { await page.getByTestId('archive-detail').getByRole('button', { name: language.accounts.close, exact: true }).click(); await page.getByTestId('archive-detail').waitFor({ state: 'hidden' }); }
async function apply() { await page.getByTestId('archive-apply').click(); await page.waitForFunction(() => !document.querySelector('[data-testid="archive-apply"]')?.disabled); }

try {
  await mkdir(artifacts, { recursive: true });
  const db = openDatabase(path.join(userData, 'traderapp.sqlite'));
  try {
    const account = (name, currency) => createAccount(db, { name, broker: '', type: 'demo', currency, startingBalanceMinor: 1_000_000 }).account.id;
    manualId = account('Archive USD', 'USD'); brokerId = account('XM archive', 'USD'); eurId = account('Archive EUR', 'EUR');
    db.prepare("UPDATE accounts SET source='mt5' WHERE id=?").run(brokerId);
    fomoId = db.prepare("SELECT id FROM mistakes WHERE code='fomo'").get().id;
    const insert = db.prepare(`INSERT INTO trades(id,account_id,strategy_id,symbol,side,status,volume,entry_price,stop_loss,take_profit,exit_price,pnl_minor,initial_risk_minor,opened_at,closed_at,source,note,setup,created_at,updated_at)
      VALUES (?,?,?,'EURUSD','buy','closed',0.2,1.1,1.095,1.11,1.105,?,10000,?,?,?,?,'Archive setup',?,?)`);
    for (let index = 0; index < 31; index++) {
      const opened = new Date(Date.UTC(2026, 8, index + 1, 10)).toISOString(), closed = new Date(Date.UTC(2026, 8, index + 1, 13, 30)).toISOString();
      const id = `manual${String(index).padStart(2, '0')}`;
      insert.run(id, manualId, 'strategy:template:smc', index % 3 === 0 ? -5000 : index % 3 === 1 ? 10000 : 0, opened, closed, 'manual', 'Fixture note', opened, closed);
      if (index % 2 === 0) db.prepare('INSERT INTO trade_mistakes(trade_id,mistake_id,created_at) VALUES (?,?,?)').run(id, fomoId, closed);
    }
    for (const [id, accountId, source, date, pnl] of [['broker', brokerId, 'mt5', '2026-10-03', -9000], ['eur', eurId, 'import', '2026-10-02', 3000]]) {
      insert.run(id, accountId, null, pnl, `${date}T07:00:00.000Z`, `${date}T08:00:00.000Z`, source, 'Broker execution fixture', `${date}T07:00:00.000Z`, `${date}T08:00:00.000Z`);
    }
    db.prepare("UPDATE trades SET external_ticket='900',external_position_id='899' WHERE id='broker'").run();
    db.prepare(`INSERT INTO trades(id,account_id,symbol,side,status,volume,entry_price,opened_at,created_at,updated_at) VALUES ('open',?,'EURUSD','buy','open',0.2,1.1,?,?,?)`).run(manualId, '2026-10-04T10:00:00.000Z', '2026-10-04T10:00:00.000Z', '2026-10-04T10:00:00.000Z');
  } finally { db.close(); }

  await launch(); await ready(33);
  assert.equal(await page.getByTestId('archive-row').count(), 25);
  assert.equal(await page.getByTestId('archive-currency-USD').count(), 1); assert.equal(await page.getByTestId('archive-currency-EUR').count(), 1);
  await page.getByTestId('archive-next').click(); await page.waitForFunction(() => document.querySelectorAll('[data-testid="archive-row"]').length === 8); await ready(33);
  await page.getByTestId('archive-previous').click(); await page.waitForFunction(() => document.querySelectorAll('[data-testid="archive-row"]').length === 25);
  await open('broker'); assert.equal(await page.getByTestId('archive-edit-financials').count(), 0);
  assert.equal(await page.getByTestId('archive-detail-sl').count(), 1); await close();
  const initialBalance = await balance(manualId);
  await open('manual30'); await page.getByTestId('archive-edit-financials').click();
  await page.keyboard.press('Escape'); await page.getByTestId('archive-execution-editor').waitFor({ state: 'hidden' });
  assert.equal(await page.getByTestId('archive-detail').isVisible(), true); // Escape only closes the nested dialog.
  await page.getByTestId('archive-edit-financials').click(); await page.locator('#archive-edit-pnl').fill('-40.00');
  await page.getByTestId('archive-execution-save').click(); await page.getByTestId('archive-execution-confirm').waitFor();
  await page.getByTestId('archive-execution-save').click(); await page.getByTestId('archive-execution-editor').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.querySelector('[data-testid="archive-detail-pnl"]')?.textContent?.includes('40'));
  assert.equal(await balance(manualId), initialBalance + 1000);

  const imagePath = path.join(userData, 'fixture.png'); await page.screenshot({ path: imagePath, clip: { x: 0, y: 0, width: 240, height: 120 } });
  await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, imagePath);
  await page.getByTestId('archive-review').click(); await page.locator('#review-notes').fill('=SUM(1,2)\nLine "quoted", value');
  await page.locator('#review-emotion-rating').selectOption('4');
  await page.getByTestId('trade-review-dialog').getByRole('button', { name: ru.dailyPlan.uploadScreenshot, exact: true }).click();
  await page.getByTestId('trade-review-dialog').locator('img').waitFor(); await page.getByTestId('trade-review-save').click();
  await page.getByTestId('trade-review-dialog').waitFor({ state: 'hidden' }); await page.getByTestId('archive-detail').locator('img').waitFor();
  assert.ok((await detail('manual30')).rules.every(rule => rule.postHoc)); await page.getByTestId('archive-detail').screenshot({ path: path.join(artifacts, 'archive-detail-ru.png') }); await close();
  await page.getByRole('button',{name:'Графики',exact:true}).click();
  await page.getByTestId('trade-gallery-card').filter({has:page.locator('img')}).first().waitFor();
  assert.equal(await page.getByTestId('trade-gallery-card').count(),25);
  await page.getByTestId('trade-calendar').waitFor();
  assert.equal(await page.getByTestId('calendar-trade-preview').count(),3);
  assert.equal(await page.getByTestId('trade-gallery').evaluate(node=>node.scrollWidth<=node.clientWidth),true,'Gallery must not overflow');
  assert.equal(await page.getByTestId('trade-gallery-card').evaluateAll(nodes=>nodes.every(node=>node.querySelector('.trade-gallery-heading').getBoundingClientRect().right<=node.getBoundingClientRect().right)),true,'All card metadata must fit, including long strategies');
  await page.getByTestId('trade-gallery').evaluate(node=>node.scrollIntoView({block:'start'}));
  await page.screenshot({path:path.join(artifacts,'archive-gallery-ru.png')});
  await page.getByTestId('trade-calendar').evaluate(node=>node.scrollIntoView({block:'start'}));
  await page.screenshot({path:path.join(artifacts,'archive-gallery-calendar-ru.png')});
  await page.getByTestId('gallery-add-photo').first().click();
  await page.getByTestId('trade-review-dialog').waitFor();
  await page.getByTestId('trade-review-dialog').getByRole('button',{name:ru.dailyPlan.cancel,exact:true}).click();await close();
  await page.getByTestId('gallery-next').click();await page.waitForFunction(()=>document.querySelectorAll('[data-testid="trade-gallery-card"]').length===8);
  assert.equal(await page.getByTestId('calendar-trade-preview').count(),3,'Calendar must not shrink with gallery pagination');
  await page.getByTestId('gallery-previous').click();await page.waitForFunction(()=>document.querySelectorAll('[data-testid="trade-gallery-card"]').length===25);
  await page.getByRole('button',{name:'Таблица',exact:true}).click();

  await page.locator('#archive-account').selectOption(manualId); await page.locator('#archive-session').selectOption('london');
  await page.locator('#archive-strategy').selectOption('strategy:template:smc'); await page.locator('#archive-instrument').selectOption('EURUSD');
  await page.locator('#archive-date-from').fill('2026-09-01'); await page.locator('#archive-date-to').fill('2026-10-01'); await apply(); await ready(31);
  await page.getByTestId('archive-sort-pnl').click(); await page.waitForFunction(() => document.querySelector('[data-testid="archive-sort-pnl"]')?.closest('th')?.getAttribute('aria-sort') === 'ascending');
  const exportPath = path.join(userData, 'filtered.csv');
  await app.evaluate(({ dialog }, file) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: file }); }, exportPath);
  await page.getByTestId('archive-export').click(); await page.getByText(ru.archive.exported.replace('{{count}}', '31'), { exact: true }).waitFor();
  const csv = await readFile(exportPath, 'utf8'); assert.ok(csv.startsWith('\uFEFF')); assert.ok(csv.includes("\"'=SUM(1,2)")); assert.ok(csv.includes('Line ""quoted"", value'));
  assert.equal((csv.match(/"manual\d{2}"/g) ?? []).length, 31); assert.ok(!csv.includes('"broker"')); assert.ok(csv.includes((await detail('manual30')).screenshotId));
  await page.locator('#archive-result').selectOption('loss'); await page.locator('#archive-mistake').selectOption(fomoId); await apply(); await ready(6);
  await page.getByTestId('archive-reset').click(); await ready(33);
  await page.getByTestId('archive-tab-analytics').click(); await page.getByTestId('archive-analytics').waitFor();
  assert.ok(await page.locator('.recharts-surface').count() >= 3); await page.locator('#archive-trend-period').selectOption('month');
  await page.waitForFunction(() => !document.querySelector('#archive-trend-period')?.disabled);
  await page.locator('#archive-chart-currency').selectOption('USD');
  await page.getByTestId('archive-analytics').evaluate(node => node.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: path.join(artifacts, 'archive-analytics-ru.png') });
  await page.locator('#archive-chart-currency').selectOption('EUR');

  await navigate(ru, 'settings'); await page.getByTestId('mistake-create').click(); await page.locator('#mistake-name-ru').fill('Слишком поздний вход'); await page.locator('#mistake-name-kk').fill('Кеш кіру'); await page.getByTestId('mistake-save').click();
  await page.getByTestId('mistake-editor').waitFor({ state: 'hidden' });
  let custom = (await value('mistakes:list')).find(item => item.nameRu === 'Слишком поздний вход'); assert.ok(custom);
  await page.locator(`[data-mistake-id="${custom.id}"]`).getByTestId('mistake-edit').click(); await page.locator('#mistake-name-ru').fill('Поздний вход'); await page.getByTestId('mistake-save').click(); await page.getByTestId('mistake-editor').waitFor({ state: 'hidden' });
  await page.locator('#session-utc-offset').fill('120'); await page.getByTestId('session-save').click(); await page.getByTestId('archive-session-settings').getByRole('status').waitFor();
  await navigate(ru, 'archive'); await ready(33); await open('manual30'); await page.getByTestId(`archive-tag-${custom.id}`).check(); await page.getByTestId('archive-save-tags').click();
  await page.getByTestId('archive-detail').getByRole('status').waitFor(); await close();
  assert.ok((await detail('manual30')).mistakeIds.includes(custom.id));
  await navigate(ru, 'settings'); await page.locator(`[data-mistake-id="${custom.id}"]`).getByTestId('mistake-retire').click(); await page.getByTestId('mistake-retire-confirm').click(); await page.getByTestId('mistake-retire-dialog').waitFor({ state: 'hidden' });
  custom = (await value('mistakes:list')).find(item => item.id === custom.id); assert.ok(custom.retiredAt);
  await navigate(ru, 'archive'); await ready(33); await open('manual30'); assert.equal(await page.getByTestId(`archive-tag-${custom.id}`).isChecked(), true);
  await page.getByTestId('archive-remove').click(); await page.getByTestId('archive-delete-dialog').getByRole('button', { name: ru.archive.cancel, exact: true }).click();
  assert.equal((await detail('manual30')).id, 'manual30'); const beforeDelete = await balance(manualId);
  await page.getByTestId('archive-remove').click(); await page.getByTestId('archive-delete-confirm').click(); await page.getByTestId('archive-detail').waitFor({ state: 'hidden' }); await ready(32);
  assert.equal(await balance(manualId), beforeDelete); assert.deepEqual(await invoke('archive:get', { id: 'manual30' }), { ok: false, error: 'TRADE_NOT_FOUND' });

  await invoke('settings:set', { key: 'language', value: 'kk' }); await page.reload(); await page.getByRole('heading', { level: 1 }).waitFor(); await navigate(kk, 'archive'); await ready(32);
  await page.getByTestId('archive-table').evaluate(node => node.parentElement.scrollIntoView({ block: 'start' }));
  assert.ok((await page.getByTestId('archive-row').first().boundingBox()).height < 150, 'Long localized names must not expand a row indefinitely');
  await page.screenshot({ path: path.join(artifacts, 'archive-kk.png') });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700)); await page.waitForFunction(() => innerWidth < 1000);
  assert.equal(await page.locator('main').evaluate(node => node.scrollWidth <= node.clientWidth), true);
  await page.getByRole('button',{name:'Графиктер',exact:true}).click();
  assert.equal(await page.locator('main').evaluate(node=>node.scrollWidth<=node.clientWidth),true,'Gallery and calendar stay within a narrow viewport');
  assert.equal(await page.getByTestId('trade-gallery-card').evaluateAll(nodes=>nodes.every(node=>node.querySelector('.trade-gallery-heading').getBoundingClientRect().right<=node.getBoundingClientRect().right)),true);
  await page.getByRole('button',{name:'Кесте',exact:true}).click();
  await page.locator('#archive-date-from').fill('2020-01-01'); await page.locator('#archive-date-to').fill('2020-01-02'); await apply();
  await page.getByText(kk.archive.empty, { exact: true }).waitFor(); assert.equal(await page.getByTestId('archive-export').isDisabled(), true);
  await app.close(); app = null; await launch(kk); await ready(32);
  assert.equal((await value('archive:get-sessions')).utcOffsetMinutes, 120); assert.equal((await value('archive:list', query)).total, 32);
  assert.deepEqual(errors, []);
  console.log('Archive smoke passed: full-set stats/pagination, all filters, sorting, broker read-only detail, manual corrections/balance, nested dialogs, review/screenshot, formula-safe full CSV, charts, mistake CRUD/retirement, session settings, soft deletion, RU/KK, responsive layout, empty state and restart.');
} catch (error) {
  if (page && !page.isClosed()) { await page.screenshot({ path: path.join(artifacts, 'archive-smoke-failure.png') }); console.error(await page.locator('[role="alert"]').allTextContents()); }
  throw error;
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(path.resolve(userData)), path.resolve(os.tmpdir()), 'Unsafe cleanup');
  assert.ok(path.basename(userData).startsWith('traderapp-archive-smoke-'), 'Unsafe cleanup');
  await rm(userData, { recursive: true, force: true });
}
