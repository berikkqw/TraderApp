import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
import { openDatabase } from '../dist-electron/electron/db.js';
import { createAccount } from '../dist-electron/electron/accounts.js';
import { saveDailyPlan } from '../dist-electron/electron/trade-plans.js';
import { getSessionSettings, setSessionSettings } from '../dist-electron/electron/session-settings.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-journal-calendar-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData }; delete env.ELECTRON_RUN_AS_NODE;
const day = '2026-10-13'; let app, page, accountId, journalId, newsId;
const errors = [];
const invoke = (channel, request) => page.evaluate(({ channel, request }) => window.desktop.invoke(channel, request), { channel, request });
async function value(channel, request) { const result = await invoke(channel, request); assert.equal(result.ok, true, JSON.stringify(result)); return result.value; }
const navigate = (language, key) => page.getByRole('navigation').getByRole('button', { name: language.navigation[key], exact: true }).click();
const close = async (testId, language = ru) => { await page.getByTestId(testId).getByRole('button', { name: language.accounts.close, exact: true }).click(); await page.getByTestId(testId).waitFor({ state: 'hidden' }); };
const journals = () => value('journal:list', { search: '', dateFrom: null, dateTo: null, tag: null, page: 1, pageSize: 100 });
const news = () => value('news:list', { dateFrom: '2026-10-01', dateTo: '2026-10-31' });
async function launch(language = ru) { app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 30000 }); page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await page.getByRole('heading', { level: 1 }).waitFor(); await page.getByRole('navigation').getByRole('button', { name: language.navigation.journal, exact: true }).click(); await page.getByTestId('journal-page').waitFor(); }
async function calendar(language = ru) { await navigate(language, 'calendar'); await page.locator('#calendar-month').fill('2026-10'); await page.getByTestId(`calendar-day-${day}`).waitFor(); await page.waitForFunction(() => !document.querySelector('[data-testid="calendar-manage-news"]')?.disabled); }
async function openDay(language = ru) { await calendar(language); await page.getByTestId(`calendar-day-${day}`).click(); await page.getByTestId('calendar-day-panel').waitFor(); await page.getByTestId('calendar-day-trade').first().waitFor(); }

try {
  await mkdir(artifacts, { recursive: true });
  const db = openDatabase(path.join(userData, 'traderapp.sqlite'));
  try {
    accountId = createAccount(db, { name: 'Calendar USD', broker: '', type: 'demo', currency: 'USD', startingBalanceMinor: 1_000_000 }).account.id;
    const euroId = createAccount(db, { name: 'Calendar EUR', broker: '', type: 'real', currency: 'EUR', startingBalanceMinor: 1_000_000 }).account.id;
    setSessionSettings(db, { ...getSessionSettings(db), utcOffsetMinutes: 300 });
    const insert = db.prepare(`INSERT INTO trades(id,account_id,symbol,side,status,volume,entry_price,exit_price,pnl_minor,opened_at,closed_at,created_at,updated_at,archive_deleted_at)
      VALUES (?,?,'EURUSD','buy',?,0.2,1.1,1.105,?,'2026-10-12T18:00:00.000Z',?,'2026-10-12T18:00:00.000Z','2026-10-13T20:00:00.000Z',?)`);
    insert.run('cal-win', accountId, 'closed', 10000, '2026-10-12T20:00:00.000Z', null);
    insert.run('cal-loss', accountId, 'closed', -3000, '2026-10-13T18:30:00.000Z', null);
    insert.run('cal-next', accountId, 'closed', -20000, '2026-10-13T19:00:00.000Z', null);
    insert.run('cal-eur', euroId, 'closed', 4000, '2026-10-13T10:00:00.000Z', null);
    insert.run('cal-hidden', accountId, 'closed', 999999, '2026-10-13T12:00:00.000Z', '2026-10-13T20:00:00.000Z');
    insert.run('cal-open', accountId, 'open', 888888, null, null);
    saveDailyPlan(db, { accountId, date: day, biases: [], maxTrades: 4, maxLossMinor: 30000, strategyIds: [], news: [{ text: 'Read the release before trading', eventId: null }], notes: 'Calendar-linked daily plan' });
  } finally { db.close(); }

  await launch(); await page.getByTestId('journal-new').click(); await page.locator('#journal-date').fill(day); await page.locator('#journal-mood').selectOption('4');
  await page.locator('#journal-marketNotes').fill('Дисциплина: risk%_ recorded before the session.'); await page.locator('#journal-wentWell').fill('Waited for confirmation'); await page.locator('#journal-wentWrong').fill('Hesitated'); await page.locator('#journal-lessons').fill('Keep the original risk'); await page.locator('#journal-tags').fill('фокус, терпение');
  const imagePath = path.join(userData, 'journal.png'); await page.screenshot({ path: imagePath, clip: { x: 0, y: 0, width: 240, height: 120 } });
  await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, imagePath);
  await page.getByTestId('journal-add-image').click(); await page.getByTestId('journal-editor').locator('img').waitFor();
  await page.getByTestId('journal-add-image').click(); await page.waitForFunction(() => document.querySelectorAll('[data-testid="journal-editor"] img').length === 2);
  await page.getByTestId('journal-remove-image').first().click(); assert.equal(await page.getByTestId('journal-editor').locator('img').count(), 1);
  await page.getByTestId('journal-save').click(); await page.getByTestId('journal-editor').waitFor({ state: 'hidden' });
  await page.getByTestId('journal-detail').locator('img').waitFor(); journalId = (await journals()).entries[0].id;
  assert.equal(await page.getByTestId('journal-detail-mood').innerText(), '4 / 5');
  await page.getByTestId('journal-edit').click(); await page.keyboard.press('Escape'); await page.getByTestId('journal-editor').waitFor({ state: 'hidden' }); assert.equal(await page.getByTestId('journal-detail').isVisible(), true);
  await page.getByTestId('journal-edit').click(); await page.locator('#journal-lessons').fill('Wait for a complete setup'); await page.getByTestId('journal-save').click(); await page.getByTestId('journal-editor').waitFor({ state: 'hidden' });
  assert.equal((await value('journal:get', { id: journalId })).lessons, 'Wait for a complete setup');
  await page.getByTestId('journal-detail').screenshot({ path: path.join(artifacts, 'journal-detail-ru.png') }); await close('journal-detail');
  for (let index = 1; index <= 12; index++) await value('journal:create', { date: `2026-09-${String(index).padStart(2, '0')}`, mood: 3, marketNotes: `Reflection ${index}`, wentWell: '', wentWrong: '', lessons: '', tags: [], attachmentIds: [] });
  await page.getByRole('button', { name: ru.journal.refresh, exact: true }).click(); await page.waitForFunction(() => document.querySelectorAll('[data-testid="journal-entry"]').length === 10);
  await page.getByTestId('journal-next').click(); await page.waitForFunction(() => document.querySelectorAll('[data-testid="journal-entry"]').length === 3);
  await page.getByTestId('journal-filters').locator('summary').click(); await page.locator('#journal-search').fill('ДИСЦИПЛИНА'); await page.locator('#journal-filter-from').fill(day); await page.locator('#journal-filter-to').fill(day); await page.locator('#journal-filter-tag').selectOption('фокус'); await page.getByTestId('journal-apply').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="journal-entry"]').length === 1); assert.equal(await page.getByTestId('journal-entry').getAttribute('data-entry-id'), journalId);

  await calendar(); const summary = await value('calendar:month', { month: '2026-10', accountId: null });
  assert.equal(summary.tradeCount, 4); assert.equal(summary.summaries.find(item => item.currency === 'USD').pnlMinor, -13000); assert.equal(summary.summaries.find(item => item.currency === 'USD').winDays, 1); assert.equal(summary.summaries.find(item => item.currency === 'USD').lossDays, 1);
  assert.equal(await page.getByTestId(`calendar-day-${day}`).getByTestId('calendar-journal-indicator').count(), 1);
  assert.match(await page.getByTestId(`calendar-day-${day}`).getByTestId('calendar-pnl-USD').innerText(), /70/); assert.match(await page.getByTestId(`calendar-day-${day}`).getByTestId('calendar-pnl-EUR').innerText(), /40/);
  await page.locator('#calendar-currency').selectOption('EUR'); assert.equal(await page.getByTestId('calendar-summary-totalPnl-USD').count(), 0); await page.locator('#calendar-currency').selectOption('');
  await page.locator('#calendar-account').selectOption(accountId); await page.waitForFunction(() => !document.querySelector('[data-testid="calendar-manage-news"]')?.disabled); assert.equal(await page.getByTestId(`calendar-day-${day}`).getByTestId('calendar-pnl-EUR').count(), 0); await page.locator('#calendar-account').selectOption('');
  await page.waitForFunction(() => !document.querySelector('[data-testid="calendar-manage-news"]')?.disabled);
  await page.getByTestId('calendar-manage-news').click(); await page.getByTestId('news-new').click(); await page.locator('#news-date').fill(day); await page.locator('#news-time').fill('13:30'); await page.locator('#news-currency').fill('USD'); await page.locator('#news-impact').selectOption('high'); await page.locator('#news-title').fill('Policy release'); await page.getByTestId('news-save').click(); await page.getByTestId('news-editor').waitFor({ state: 'hidden' });
  newsId = (await news()).events[0].id; assert.equal((await news()).events[0].scheduledAt, '2026-10-13T08:30:00.000Z');
  await page.getByTestId('news-edit').click(); await page.locator('#news-time').fill('14:00'); await page.locator('#news-title').fill('Policy update'); await page.getByTestId('news-save').click(); await page.getByTestId('news-editor').waitFor({ state: 'hidden' });
  const csvPath = path.join(userData, 'events.csv');
  await writeFile(csvPath, 'date,time,currency,impact,title\n2026-10-13,14:00,USD,high,Policy update\n2026-10-14,09:00,EUR,medium,"Survey, preliminary"\n2026-10-13,18:00,USD,low,Market notes\n2026-10-13,18:00,usd,LOW,market NOTES');
  await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, csvPath);
  await page.getByTestId('news-import').click(); await page.getByTestId('news-import-preview').waitFor(); assert.equal((await news()).events.length, 1);
  await page.keyboard.press('Escape'); await page.getByTestId('news-import-preview').waitFor({ state: 'hidden' }); assert.equal(await page.getByTestId('news-manager').isVisible(), true);
  await page.getByTestId('news-import').click(); await page.getByTestId('news-import-confirm').click(); await page.getByTestId('news-import-preview').waitFor({ state: 'hidden' }); await page.getByTestId('news-import-success').waitFor(); assert.equal((await news()).events.length, 3);
  await page.getByTestId('news-import').click(); await page.getByTestId('news-import-preview').waitFor(); assert.equal(await page.getByTestId('news-import-confirm').isDisabled(), true); await page.keyboard.press('Escape');
  await writeFile(csvPath, 'date,time,currency,impact,title\n2026-10-15,12:00,USD,high,Valid prefix\n2026-02-30,12:00,USD,high,Invalid'); await page.getByTestId('news-import').click(); await page.getByTestId('news-manager').getByRole('alert').waitFor(); assert.equal((await news()).events.length, 3); await close('news-manager');

  await page.getByTestId('calendar-grid').evaluate(node => node.scrollIntoView({ block: 'start' })); await page.screenshot({ path: path.join(artifacts, 'calendar-ru.png') });
  await openDay(); assert.equal(await page.getByTestId('calendar-day-trade').count(), 3); assert.equal(await page.getByTestId('calendar-day-plan').count(), 1); assert.equal(await page.getByTestId('calendar-day-journal').count(), 1);
  await page.getByTestId('calendar-open-trade').first().click(); await page.getByTestId('archive-detail-entry').waitFor(); await close('archive-detail');
  await openDay(); await page.getByTestId('calendar-open-journal').click(); await page.getByTestId('journal-detail-mood').waitFor(); assert.equal(await page.getByTestId('journal-detail-lessons').innerText(), 'Wait for a complete setup'); await close('journal-detail');
  await openDay(); await page.getByTestId('calendar-open-plan').click(); await page.getByTestId('daily-plan-form').waitFor({ state: 'attached' }); assert.equal(await page.locator('#daily-date').inputValue(), day); assert.equal(await page.locator('#daily-account').inputValue(), accountId);
  await page.locator('summary').filter({ hasText: ru.dailyPlan.dailyEditor }).click(); await page.getByTestId(`daily-news-event-${newsId}`).check(); await page.getByTestId('daily-plan-save').click();
  await page.waitForFunction(async ({ accountId, day, newsId }) => { const result = await window.desktop.invoke('planning:snapshot', { accountId, date: day }); return result.ok && result.value.dailyPlan.news.some(item => item.eventId === newsId); }, { accountId, day, newsId });
  await page.getByRole('button', { name: ru.dailyPlan.newsOpenCalendar, exact: true }).click(); await page.getByTestId('news-editor').waitFor(); assert.equal(await page.locator('#news-title').inputValue(), 'Policy update'); await close('news-editor');
  await page.locator(`[data-event-id="${newsId}"]`).getByTestId('news-delete').click(); await page.getByTestId('news-delete-confirmation').getByRole('button', { name: ru.news.cancel, exact: true }).click(); assert.equal((await news()).events.length, 3);
  await page.locator(`[data-event-id="${newsId}"]`).getByTestId('news-delete').click(); await page.getByTestId('news-confirm-delete').click(); await page.getByTestId('news-delete-confirmation').waitFor({ state: 'hidden' }); assert.equal((await news()).events.length, 2);
  const plan = await value('planning:snapshot', { accountId, date: day }); assert.ok(plan.dailyPlan.news.some(item => item.text.includes('Policy update') && item.eventId === null)); await close('calendar-day-panel');

  await page.getByTestId('calendar-day-2026-10-15').click(); await page.getByTestId('calendar-add-journal').click(); await page.getByTestId('journal-editor').waitFor(); assert.equal(await page.locator('#journal-date').inputValue(), '2026-10-15'); await close('journal-editor');
  await openDay(); await page.getByTestId('calendar-open-journal').click(); await page.getByTestId('journal-delete').click(); await page.getByTestId('journal-delete-confirmation').getByRole('button', { name: ru.journal.cancel, exact: true }).click();
  assert.equal((await value('journal:get', { id: journalId })).attachmentIds.length, 1); await close('journal-detail');
  // Delete a disposable entry through the same confirmation UI, preserving the illustrated reflection.
  await page.getByTestId('journal-filters').evaluate(node => { node.open = true; }); await page.getByTestId('journal-reset').click(); await page.getByTestId('journal-entry').nth(1).getByTestId('journal-open').click(); await page.getByTestId('journal-delete').click(); await page.getByTestId('journal-confirm-delete').click(); await page.getByTestId('journal-detail').waitFor({ state: 'hidden' }); assert.equal((await journals()).total, 12);
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]') && document.body.style.overflow !== 'hidden');

  const settings = await value('archive:get-sessions'); await value('archive:set-sessions', { ...settings, utcOffsetMinutes: 0 });
  await page.clock.setFixedTime(new Date('2026-09-30T20:00:00.000Z'));
  await navigate(ru, 'calendar'); await page.waitForFunction(() => document.querySelector('#calendar-month')?.value === '2026-09');
  await page.locator('#calendar-month').fill('2026-10'); await page.getByTestId('calendar-page').getByRole('button', { name: ru.calendar.today, exact: true }).click(); assert.equal(await page.locator('#calendar-month').inputValue(), '2026-09');
  await invoke('settings:set', { key: 'language', value: 'kk' }); await page.reload(); await page.getByRole('navigation').getByRole('button', { name: kk.navigation.journal, exact: true }).click(); await page.getByTestId('journal-page').waitFor(); await calendar(kk);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700)); await page.waitForFunction(() => innerWidth < 1000); assert.equal(await page.locator('main').evaluate(node => node.scrollWidth <= node.clientWidth), true);
  await page.getByTestId('calendar-grid').evaluate(node => node.scrollIntoView({ block: 'start' })); await page.screenshot({ path: path.join(artifacts, 'calendar-kk.png') });
  await app.close(); app = null; await launch(kk); assert.equal((await journals()).total, 12); assert.equal((await news()).events.length, 2);
  const entry = await value('journal:get', { id: journalId }); assert.ok((await value('journal:image', { id: entry.attachmentIds[0] })).preview.startsWith('data:image/png;base64,'));
  assert.deepEqual(errors, []);
  console.log('Journal/Calendar smoke passed: reflection CRUD/search/tags/pagination/images, currency-separated close-date totals, timezone boundaries, calendar day links, Daily Plan news links, event CRUD, atomic CSV preview/dedupe, nested dialogs, RU/KK, responsive layout and restart.');
} catch (error) {
  if (page && !page.isClosed()) { await page.screenshot({ path: path.join(artifacts, 'journal-calendar-smoke-failure.png') }); console.error(await page.locator('[role="alert"]').allTextContents()); }
  throw error;
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(path.resolve(userData)), path.resolve(os.tmpdir()), 'Unsafe cleanup');
  assert.ok(path.basename(userData).startsWith('traderapp-journal-calendar-smoke-'), 'Unsafe cleanup');
  await rm(userData, { recursive: true, force: true });
}

