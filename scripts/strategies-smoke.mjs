import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
import { openDatabase } from '../dist-electron/electron/db.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-strategies-smoke-'));
const artifacts = path.join(root, '.artifacts');
const ru = JSON.parse(await readFile(path.join(root, 'src/i18n/ru.json'), 'utf8'));
const kk = JSON.parse(await readFile(path.join(root, 'src/i18n/kk.json'), 'utf8'));
const env = { ...process.env, TRADERAPP_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE;
let app, page;
const errors = [];
const all = () => page.evaluate(() => window.desktop.invoke('strategies:list', undefined));
const detail = async id => {
  const result = await page.evaluate(id => window.desktop.invoke('strategies:get', { id }), id);
  assert.equal(result.ok, true);
  return result.value;
};
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
async function navigate(language, key) { await button(page, language.navigation[key]).click(); }
async function launch(language = ru) {
  app = await electron.launch({ args: ['.'], cwd: root, env, timeout: 30000 });
  page = await app.firstWindow();
  page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('heading', { level: 1 }).waitFor();
  await navigate(language, 'strategies');
  await page.getByTestId('strategy-detail').waitFor();
}
async function select(id) {
  await page.locator(`[data-strategy-id="${id}"]`).click();
  await page.getByTestId('strategy-detail').waitFor();
}
async function cloneTemplate(key, language, name) {
  const source = (await all()).find(item => item.templateKey === key);
  await select(source.id);
  const panel = page.getByTestId('strategy-detail');
  assert.equal(await button(panel, language.strategies.delete).count(), 0);
  assert.equal(await button(panel, language.strategies.edit).count(), 0);
  await button(panel, language.strategies.clone).click();
  const dialog = page.getByTestId('strategy-clone-dialog');
  await dialog.locator('#strategy-clone-name').fill(name);
  await button(dialog, language.strategies.confirmClone).click();
  await dialog.waitFor({ state: 'hidden' });
  await panel.getByRole('heading', { name, exact: true }).waitFor();
  const copy = (await all()).find(item => item.name === name);
  assert.equal(copy.isTemplate, false);
  assert.equal(copy.ruleCount, 10);
  return (await detail(copy.id)).strategy;
}
try {
  await mkdir(artifacts, { recursive: true });
  await launch();
  const templates = await all();
  assert.equal(templates.length, 5);
  assert.ok(templates.every(item => item.isTemplate && item.ruleCount === (item.templateKey ? 10 : 8)));
  assert.equal(await page.getByTestId('strategy-closed-count').innerText(), '0');
  assert.equal(await page.getByTestId('strategy-win-rate').innerText(), '—');
  const protectedTemplate = templates[0];
  assert.deepEqual(await page.evaluate(row => window.desktop.invoke('strategies:delete', {
    id: row.id, expectedUpdatedAt: row.updatedAt,
  }), protectedTemplate), { ok: false, error: 'TEMPLATE_READ_ONLY' });
  assert.deepEqual(await page.evaluate(row => window.desktop.invoke('strategies:update', {
    id: row.id, expectedUpdatedAt: row.updatedAt, name: 'Forbidden', description: '', markets: [], timeframes: [], rules: [],
  }), protectedTemplate), { ok: false, error: 'TEMPLATE_READ_ONLY' });
  await cloneTemplate('smc', ru, 'SMC copy');
  await cloneTemplate('ict', ru, 'ICT copy');

  await button(page, `+ ${ru.strategies.create}`).click();
  const editor = page.getByTestId('strategy-editor');
  await editor.locator('#strategy-name').fill('Session structure');
  await editor.locator('#strategy-description').fill('Test entry criteria and risk discipline.');
  await editor.locator('#strategy-markets').fill('EURUSD, XAUUSD');
  await editor.locator('#strategy-timeframes').fill('M15, H1');
  const group = page.getByTestId('strategy-rule-group-structure');
  await button(group, `+ ${ru.strategies.addRule}`).click();
  await group.getByTestId('strategy-rule-editor').nth(0).getByLabel(ru.strategies.ruleText, { exact: true }).fill('Mark the structure');
  await button(group, `+ ${ru.strategies.addRule}`).click();
  await group.getByTestId('strategy-rule-editor').nth(1).getByLabel(ru.strategies.ruleText, { exact: true }).fill('Wait for the close');
  await button(editor, ru.strategies.save).click();
  await editor.waitFor({ state: 'hidden' });
  const created = (await all()).find(item => item.name === 'Session structure');
  const before = (await detail(created.id)).strategy;
  assert.deepEqual(before.markets, ['EURUSD', 'XAUUSD']);
  assert.deepEqual(before.timeframes, ['M15', 'H1']);

  await button(page.getByTestId('strategy-detail'), ru.strategies.edit).click();
  const rows = group.getByTestId('strategy-rule-editor');
  // Initiate the native drag before target hover can scroll this long editor.
  await rows.nth(0).getByTestId('strategy-rule-drag').hover();
  const grip = await rows.nth(0).getByTestId('strategy-rule-drag').boundingBox();
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 12, grip.y + grip.height / 2, { steps: 4 });
  await rows.nth(1).hover();
  await rows.nth(1).hover();
  await page.mouse.up();
  assert.equal(await rows.nth(0).getByLabel(ru.strategies.ruleText, { exact: true }).inputValue(), 'Wait for the close');
  await rows.nth(0).getByLabel(ru.strategies.required, { exact: true }).uncheck();
  await editor.locator('#strategy-name').fill('Session structure updated');
  await button(editor, ru.strategies.save).click();
  await editor.waitFor({ state: 'hidden' });
  const reordered = (await detail(created.id)).strategy;
  assert.deepEqual(reordered.rules.map(item => item.id), before.rules.map(item => item.id).reverse());
  assert.equal(reordered.rules[0].required, false);
  assert.deepEqual(reordered.rules.map(item => item.sortOrder), [0, 1]);
  // Exercise keyboard-accessible movement and changing a rule's group.
  await button(page.getByTestId('strategy-detail'), ru.strategies.edit).click();
  await button(rows.nth(1), ru.strategies.moveUp).focus();
  await page.keyboard.press('Enter');
  assert.equal(await rows.nth(0).getByLabel(ru.strategies.ruleText, { exact: true }).inputValue(), 'Mark the structure');
  await rows.nth(0).getByLabel(ru.strategies.ruleGroup, { exact: true }).selectOption('htfBias');
  await button(editor, ru.strategies.save).click();
  await editor.waitFor({ state: 'hidden' });
  const edited = (await detail(created.id)).strategy;
  assert.equal(edited.rules[0].group, 'htfBias');
  assert.deepEqual(new Set(edited.rules.map(item => item.id)), new Set(before.rules.map(item => item.id)));

  await navigate(ru, 'settings');
  await page.locator('#language:enabled').waitFor();
  await page.locator('#language').selectOption('kk');
  await navigate(kk, 'strategies');
  await page.getByTestId('strategy-detail').waitFor();
  const kazakhClone = await cloneTemplate('snr', kk, 'SNR көшірмесі');
  const snr = (await detail('strategy:template:snr')).strategy;
  assert.equal(kazakhClone.rules[0].text, snr.rules[0].translations.kk);
  assert.equal(kazakhClone.description, snr.translations.kk.description);
  assert.equal(kazakhClone.translations, null);
  assert.equal(await page.locator('html').getAttribute('lang'), 'kk');
  assert.doesNotMatch(await page.getByTestId('strategies-page').innerText(), /strategies\./);
  await page.locator('#main-content').evaluate(element => { element.scrollTop = 0; });
  await page.screenshot({ path: path.join(artifacts, 'strategies-kk.png') });

  const accountIds = await page.evaluate(async () => {
    const usd = await window.desktop.invoke('accounts:create', { name: 'USD fixture', broker: 'Smoke', type: 'demo', currency: 'USD', startingBalanceMinor: 100000 });
    const eur = await window.desktop.invoke('accounts:create', { name: 'EUR fixture', broker: 'Smoke', type: 'real', currency: 'EUR', startingBalanceMinor: 100000 });
    return [usd.account.id, eur.account.id];
  });
  await app.close(); app = undefined;
  // Fixtures exist only in this test's temporary DB, while Electron is closed.
  const db = openDatabase(path.join(userData, 'traderapp.sqlite'));
  try {
    const at = '2026-01-01T12:00:00.000Z';
    const insert = db.prepare(`INSERT INTO trades(id,account_id,strategy_id,symbol,side,status,volume,entry_price,pnl_minor,opened_at,closed_at,created_at,updated_at,initial_risk_minor,session)
      VALUES (?, ?, ?, 'EURUSD', 'buy', ?, 1, 1.1, ?, ?, ?, ?, ?, ?, ?)`);
    for (const [id, accountId, status, pnl, risk, session] of [
      ['win-usd', accountIds[0], 'closed', 20000, 10000, 'london'],
      ['loss-usd', accountIds[0], 'closed', -10000, 10000, 'london'],
      ['flat-usd', accountIds[0], 'closed', 0, null, null],
      ['open-usd', accountIds[0], 'open', 999999, null, null],
      ['win-eur', accountIds[1], 'closed', 3000, 1000, 'newYork'],
      ['loss-eur', accountIds[1], 'closed', -1000, 1000, 'newYork'],
    ]) insert.run(id, accountId, created.id, status, pnl, at, status === 'closed' ? at : null, at, at, risk, session);
    db.prepare(`INSERT INTO trade_rule_checks(id,trade_id,strategy_rule_id,rule_text,is_checked,created_at,updated_at)
      VALUES ('historical-check','win-usd',?,'Original rule snapshot',1,?,?)`).run(edited.rules[0].id, at, at);
  } finally { db.close(); }
  await launch(kk);
  await select(created.id);
  const populated = (await detail(created.id)).stats;
  assert.equal(populated.tradeCount, 5);
  assert.equal(populated.openTradeCount, 1);
  assert.equal(populated.winRate, 40);
  assert.equal(populated.avgR, 0.75);
  assert.equal(populated.rSampleCount, 4);
  assert.equal(populated.missingSessionCount, 0);
  // The previously unclassified noon breakeven is now London: 1/3 versus New York's 1/2.
  assert.deepEqual(populated.bestSession, { session: 'newYork', winRate: 50, tradeCount: 2 });
  assert.equal(await page.getByTestId('strategy-win-rate').innerText(), '40%');
  assert.match(await page.getByTestId('strategy-average-r').innerText(), /0[,.]75 R/);
  assert.equal(await page.getByTestId('strategy-pf-USD').innerText(), '2');
  assert.equal(await page.getByTestId('strategy-pf-EUR').innerText(), '3');
  await page.getByTestId('strategy-statistics').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(artifacts, 'strategies-statistics.png') });

  await button(page.getByTestId('strategy-detail'), kk.strategies.delete).click();
  await button(page.getByTestId('strategy-delete-dialog'), kk.strategies.cancel).click();
  assert.ok((await all()).some(item => item.id === created.id));
  await button(page.getByTestId('strategy-detail'), kk.strategies.delete).click();
  await button(page.getByTestId('strategy-delete-dialog'), kk.strategies.confirmDelete).click();
  await page.getByTestId('strategy-delete-dialog').waitFor({ state: 'hidden' });
  assert.equal((await all()).some(item => item.id === created.id), false);
  assert.equal((await all()).filter(item => item.isTemplate).length, 5);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700));
  await page.waitForFunction(() => window.innerWidth < 1000);
  assert.equal(await page.locator('#main-content').evaluate(element => element.scrollWidth <= element.clientWidth), true, 'Strategies must fit the minimum window width');
  await app.close(); app = undefined;
  const persisted = openDatabase(path.join(userData, 'traderapp.sqlite'));
  try {
    assert.deepEqual(persisted.prepare('SELECT count(*) AS count FROM trades WHERE strategy_id IS NULL').get(), { count: 6 });
    assert.deepEqual(persisted.prepare("SELECT strategy_rule_id, rule_text FROM trade_rule_checks WHERE id = 'historical-check'").get(), { strategy_rule_id: null, rule_text: 'Original rule snapshot' });
  } finally { persisted.close(); }
  assert.deepEqual(errors, [], 'Strategies renderer should have no uncaught errors');
  console.log('Strategies desktop smoke passed: protected/localized templates, create/edit/clone/delete + cancellation, native drag and keyboard rule order, required/group metadata, historical stats per currency, restart, preserved trade checks, RU/KK.');
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(userData), os.tmpdir());
  assert.ok(path.basename(userData).startsWith('traderapp-strategies-smoke-'));
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
