import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TradePlanInput, TradeRecord, TradeReviewInput } from '../shared/tradePlans.js';
import { defaultDisciplineSettings } from '../shared/tradePlans.js';
import { openDatabase, runMigrations } from './db.js';
import { migrations } from './migrations/index.js';
import { createAccount, getAccount, updateAccount } from './accounts.js';
import { createStrategy, deleteStrategy, updateStrategy } from './strategies.js';
import { getSettings } from './settings.js';
import { cancelTradePlan, closeManualTrade, createTradePlan, getDisciplineSettings, getPlanCandidates, getPlanningSnapshot,
  getTradeRecord, linkTrade, reviewTrade, saveDailyPlan, setDisciplineSettings, startManualTrade, unlinkTrade } from './trade-plans.js';

const connections: Database.Database[] = [];
const now = '2026-10-14T12:00:00.000Z';
const deps = { validateScreenshot: (id: string) => id === 'screenshot-1' || id === 'screenshot-2' };
function localDay(at = new Date()) { return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`; }
function connect() { const db = openDatabase(':memory:'); connections.push(db); return db; }
function fixture(daily = true, source: 'manual' | 'mt5' | 'import' = 'manual') {
  const db = connect(), account = createAccount(db, { name: 'Test', type: 'demo', broker: 'XM', currency: 'USD', startingBalanceMinor: 1_000_000 }).account;
  if (source !== 'manual') db.prepare('UPDATE accounts SET source=?,broker_balance_minor=1000000 WHERE id=?').run(source, account.id);
  const strategy = createStrategy(db, { name: 'Plan', description: '', markets: ['EURUSD'], timeframes: ['M15'],
    rules: [{ text: 'Required condition', group: 'entryTrigger', required: true }, { text: 'Optional context', group: 'htfBias', required: false }] }).strategy;
  const input: TradePlanInput = { accountId: account.id, instrumentId: 'instrument:EURUSD', strategyId: strategy.id, side: 'buy',
    checkedRuleIds: [strategy.rules[0].id], setup: 'Reaction after confirmed structure', screenshotId: 'screenshot-1', entry: 1.1, stopLoss: 1.095, takeProfit: 1.11, riskPercent: 1 };
  const dailyInput = { accountId: account.id, date: localDay(), biases: [{ instrumentId: 'instrument:EURUSD', bias: 'bullish' as const, keyLevels: '1.0950' }],
    maxTrades: 3, maxLossMinor: 50000, strategyIds: [strategy.id], news: [{ text: 'Check planned release', eventId: null }], notes: 'Wait for confirmation' };
  if (daily) saveDailyPlan(db, dailyInput);
  return { db, account, strategy, input, dailyInput };
}
function revision(trade: TradeRecord) { return { id: trade.id, expectedUpdatedAt: trade.updatedAt }; }
function review(trade: TradeRecord, extra: Partial<TradeReviewInput> = {}): TradeReviewInput {
  return { ...revision(trade), strategyId: trade.strategyId, checkedRuleIds: trade.rules.filter(rule => rule.checked && rule.ruleId).map(rule => rule.ruleId!),
    setup: trade.setup, screenshotId: trade.screenshotId, mistakeIds: [], emotionRating: 3, emotionText: 'Calm', notes: 'Reviewed', ...extra };
}
function actual(db: Database.Database, accountId: string, overrides: Record<string, unknown> = {}): TradeRecord {
  const values = { id: randomUUID(), accountId, instrumentId: 'instrument:EURUSD', symbol: 'EURUSD', side: 'buy', status: 'closed', lots: 0.2,
    entry: 1.1, sl: 1.095, tp: 1.11, exit: 1.11, pnl: 20000, opened: '2026-10-14T12:01:00.000Z', closed: '2026-10-14T12:10:00.000Z',
    ticket: randomUUID(), position: 'position-1', cycle: randomUUID(), source: 'mt5', screenshot: null, setup: '', ...overrides };
  db.prepare(`INSERT INTO trades(id,account_id,instrument_id,symbol,side,status,volume,entry_price,stop_loss,take_profit,exit_price,pnl_minor,
    opened_at,closed_at,created_at,updated_at,external_ticket,external_position_id,ticket_kind,broker_cycle_key,source,is_planned,needs_review,compliance_flags_json,screenshot_id,setup)
    VALUES (@id,@accountId,@instrumentId,@symbol,@side,@status,@lots,@entry,@sl,@tp,@exit,@pnl,@opened,@closed,@opened,@opened,@ticket,@position,'position',@cycle,@source,0,1,'["UNPLANNED_TRADE"]',@screenshot,@setup)`)
    .run(values);
  return getTradeRecord(db, values.id);
}
function link(db: Database.Database, execution: TradeRecord, plan: TradeRecord, options = {}) {
  return linkTrade(db, { ...revision(execution), planId: plan.id, expectedPlanUpdatedAt: plan.updatedAt }, options);
}
function assertBlocked(action: () => unknown, issue: string) {
  try { action(); throw new Error('Expected blocked plan'); }
  catch (error) { expect(error).toMatchObject({ message: 'PLAN_BLOCKED', issues: expect.arrayContaining([issue]) }); }
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(now)); });
afterEach(() => { vi.useRealTimers(); for (const db of connections.splice(0)) if (db.open) db.close(); });

describe('planning migration and integrity', () => {
  it('preserves old trade data, every attachment, indexes and ownership triggers while allowing the expanded lifecycle', () => {
    const db = openDatabase(':memory:', migrations.slice(0, 5)); connections.push(db);
    db.prepare(`INSERT INTO accounts(id,name,type,currency,starting_balance_minor,created_at,updated_at) VALUES ('a','A','demo','USD',10000,?,?)`).run(now, now);
    db.prepare(`INSERT INTO trades(id,account_id,symbol,side,status,volume,entry_price,pnl_minor,opened_at,closed_at,created_at,updated_at,external_ticket,source)
      VALUES ('t','a','EURUSD','buy','closed',0.2,1.1,123,?,?,?,?, 'ticket','import')`).run(now, now, now, now);
    db.prepare(`INSERT INTO trade_rule_checks(id,trade_id,rule_text,is_checked,created_at,updated_at) VALUES ('check','t','Frozen old rule',1,?,?)`).run(now, now);
    db.prepare(`INSERT INTO trade_mistakes(trade_id,mistake_id,created_at) VALUES ('t','mistake:fomo',?)`).run(now);
    db.prepare(`INSERT INTO journal_entries(id,account_id,trade_id,entry_date,content,created_at,updated_at) VALUES ('j','a','t','2026-10-14','Old journal',?,?)`).run(now, now);
    db.prepare(`INSERT INTO drawings(id,account_id,trade_id,symbol,timeframe,kind,data_json,created_at,updated_at) VALUES ('d','a','t','EURUSD','H1','line','{}',?,?)`).run(now, now);
    db.exec("CREATE INDEX custom_trade_note ON trades(note); CREATE TRIGGER custom_trade_guard BEFORE UPDATE ON trades WHEN NEW.note='forbidden' BEGIN SELECT RAISE(ABORT,'Guard'); END");
    const oldTrade = db.prepare('SELECT * FROM trades').get();
    const oldIndexes = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='trades'").all();
    runMigrations(db);
    expect(db.prepare('SELECT * FROM trades WHERE id=\'t\'').get()).toMatchObject({ ...oldTrade as object, is_planned: 0, compliance_flags_json: '["UNPLANNED_TRADE"]' });
    for (const table of ['trade_rule_checks', 'trade_mistakes', 'journal_entries', 'drawings']) expect(db.prepare(`SELECT count(*) AS n FROM ${table}`).get()).toEqual({ n: 1 });
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='trades'").all()).toEqual(expect.arrayContaining(oldIndexes));
    expect(() => db.exec("UPDATE trades SET note='forbidden' WHERE id='t'")).toThrow('Guard');
    expect(() => db.exec("UPDATE journal_entries SET account_id=NULL WHERE id='j'")).toThrow('Trade/account mismatch');
    expect(db.pragma('foreign_key_check')).toEqual([]); expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    db.exec("UPDATE trades SET status='planned',closed_at=NULL WHERE id='t'");
    expect(() => db.exec("UPDATE trades SET status='nonsense' WHERE id='t'")).toThrow();
    runMigrations(db); expect(getSettings(db).language).toBe('ru');
  });
  it('rolls back a failed foreign-key rebuild and restores enforcement, and refuses nested rebuilds', () => {
    const db = connect(), next = migrations.at(-1)!.version + 1;
    const bad = { version: next, foreignKeysOff: true, up(connection: Database.Database) {
      connection.exec('CREATE TABLE partial_migration(id TEXT)');
      connection.prepare(`INSERT INTO trade_rule_checks(id,trade_id,rule_text,created_at,updated_at) VALUES ('orphan','missing','Rule',?,?)`).run(now, now);
    } };
    expect(() => runMigrations(db, [...migrations, bad])).toThrow('foreign key integrity');
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name='partial_migration'").get()).toBeUndefined();
    expect(db.prepare('SELECT 1 FROM trade_rule_checks WHERE id=\'orphan\'').get()).toBeUndefined();
    expect(db.prepare('SELECT 1 FROM schema_migrations WHERE version=?').get(next)).toBeUndefined();
    expect(() => db.transaction(() => runMigrations(db, [...migrations, bad]))()).toThrow('existing transaction');
  });
  it('enforces realization ownership and ticket uniqueness', () => {
    const { db, account } = fixture(); const execution = actual(db, account.id);
    db.prepare('INSERT INTO broker_realizations(account_id,external_ticket,trade_id,pnl_minor,closed_at) VALUES (?,?,?,?,?)').run(account.id, 'exit1', execution.id, 100, now);
    expect(() => db.prepare('INSERT INTO broker_realizations(account_id,external_ticket,trade_id,pnl_minor,closed_at) VALUES (?,?,?,?,?)').run(account.id, 'exit1', execution.id, 100, now)).toThrow();
    expect(() => db.prepare('INSERT INTO broker_realizations(account_id,external_ticket,trade_id,pnl_minor,closed_at) VALUES (?,?,?,?,?)').run('wrong-account', 'exit2', execution.id, 100, now)).toThrow('Trade/account mismatch');
  });
});

describe('settings, daily plans and blocking validation', () => {
  it('persists discipline settings independently of language and strictly validates ranges/keys', () => {
    const db = connect(); expect(getDisciplineSettings(db)).toEqual(defaultDisciplineSettings);
    expect(setDisciplineSettings(db, { ...defaultDisciplineSettings, entryTolerancePips: 0, lotDeviationPercent: 0 })).toMatchObject({ entryTolerancePips: 0, lotDeviationPercent: 0 });
    for (const patch of [{ minRiskReward: 0 }, { maxRiskPercent: 101 }, { planValidityMinutes: 1.5 }, { lotDeviationPercent: -1 }, { entryTolerancePips: Infinity }, { extra: true }]) {
      expect(() => setDisciplineSettings(db, { ...defaultDisciplineSettings, ...patch })).toThrow('VALIDATION_ERROR');
    }
    expect(getSettings(db)).toEqual({ language: 'ru', theme: 'night' });
  });
  it('updates one structured daily plan, supports a zero-trade day and rejects invalid references and dates', () => {
    const { db, dailyInput } = fixture();
    const first = saveDailyPlan(db, dailyInput), second = saveDailyPlan(db, { ...dailyInput, maxTrades: 0, notes: 'No trading today' });
    expect(second.id).toBe(first.id); expect(Date.parse(second.updatedAt)).toBeGreaterThan(Date.parse(first.updatedAt)); expect(second.maxTrades).toBe(0);
    for (const patch of [{ date: '2026-02-30' }, { maxTrades: -1 }, { maxTrades: 1.2 }, { maxLossMinor: 0 }, { biases: [dailyInput.biases[0], dailyInput.biases[0]] }, { news: new Array(1) }]) {
      expect(() => saveDailyPlan(db, { ...dailyInput, ...patch })).toThrow('VALIDATION_ERROR');
    }
    expect(() => saveDailyPlan(db, { ...dailyInput, strategyIds: ['missing'] })).toThrow('STRATEGY_NOT_FOUND');
    expect(() => saveDailyPlan(db, { ...dailyInput, biases: [{ instrumentId: 'missing', bias: 'neutral', keyLevels: '' }] })).toThrow('INSTRUMENT_NOT_FOUND');
  });
  it('keeps the account currency fixed once a daily monetary limit exists, before any trades or cash history', () => {
    const { db, account } = fixture();
    expect(getAccount(db, { id: account.id }).hasHistory).toBe(true);
    expect(db.prepare('SELECT count(*) AS n FROM trades').get()).toEqual({ n: 0 });
    expect(() => updateAccount(db, { id: account.id, name: account.name, broker: account.broker, type: account.type,
      currency: 'JPY', startingBalanceMinor: account.startingBalanceMinor })).toThrow('CURRENCY_HAS_HISTORY');
    expect(getAccount(db, { id: account.id }).account.currency).toBe('USD');
  });
  it('reruns calculation from stored specifications and snapshots rules, discipline and money conversion', () => {
    const { db, input, strategy } = fixture(); const plan = createTradePlan(db, input, deps);
    expect(plan).toMatchObject({ status: 'planned', isPlanned: true, lots: 0.2, planLots: 0.2, entry: 1.1, planEntry: 1.1, planSl: 1.095, planTp: 1.11, pipSize: 0.0001, pipValue: 10 });
    expect(plan.rules.find(rule => rule.required)).toMatchObject({ text: 'Required condition', checked: true, postHoc: false });
    const snapshot = (db.prepare('SELECT plan_snapshot_json FROM trades WHERE id=?').get(plan.id) as { plan_snapshot_json: string }).plan_snapshot_json;
    updateStrategy(db, { id: strategy.id, expectedUpdatedAt: strategy.updatedAt, name: strategy.name, description: '', markets: [], timeframes: [],
      rules: strategy.rules.map(rule => ({ id: rule.id, text: 'Changed after saving', group: rule.group, required: rule.required })) });
    db.prepare("UPDATE instruments SET pip_value=99 WHERE id='instrument:EURUSD'").run();
    expect(getTradeRecord(db, plan.id).rules.find(rule => rule.required)?.text).toBe('Required condition');
    expect((db.prepare('SELECT plan_snapshot_json FROM trades WHERE id=?').get(plan.id) as { plan_snapshot_json: string }).plan_snapshot_json).toBe(snapshot);
    expect(() => createTradePlan(db, { ...input, lots: 50 }, deps)).toThrow('VALIDATION_ERROR');
  });
  it('blocks missing daily plan, required checks, setup/screenshot, wrong-side prices and excessive risk/RR', () => {
    const { db, input, dailyInput } = fixture(false);
    assertBlocked(() => createTradePlan(db, input, deps), 'DAILY_PLAN_REQUIRED'); saveDailyPlan(db, dailyInput);
    assertBlocked(() => createTradePlan(db, { ...input, checkedRuleIds: [] }, deps), 'REQUIRED_RULES');
    assertBlocked(() => createTradePlan(db, { ...input, setup: ' ' }, deps), 'SETUP_REQUIRED');
    assertBlocked(() => createTradePlan(db, { ...input, screenshotId: '' }, deps), 'SCREENSHOT_REQUIRED');
    expect(() => createTradePlan(db, input)).toThrow('SCREENSHOT_INVALID');
    expect(() => createTradePlan(db, { ...input, screenshotId: '../outside.png' }, deps)).toThrow('SCREENSHOT_INVALID');
    assertBlocked(() => createTradePlan(db, { ...input, stopLoss: 1.105 }, deps), 'CALCULATION_INVALID');
    assertBlocked(() => createTradePlan(db, { ...input, riskPercent: 2 }, deps), 'MAX_RISK');
    assertBlocked(() => createTradePlan(db, { ...input, takeProfit: 1.105 }, deps), 'MIN_RR');
    expect(db.prepare('SELECT count(*) AS n FROM trades').get()).toEqual({ n: 0 });
  });
  it('counts pending plans in daily limits, permits their own start, and frees expired/cancelled slots', () => {
    const { db, input, dailyInput } = fixture(); saveDailyPlan(db, { ...dailyInput, maxTrades: 1 });
    const plan = createTradePlan(db, input, deps);
    expect(getPlanningSnapshot(db, { accountId: input.accountId, date: localDay() }).discipline.tradesToday).toBe(1);
    assertBlocked(() => createTradePlan(db, input, deps), 'DAILY_TRADE_LIMIT');
    const cancelled = cancelTradePlan(db, revision(plan)); expect(cancelled.status).toBe('cancelled');
    const next = createTradePlan(db, input, deps), started = startManualTrade(db, revision(next), deps); expect(started.status).toBe('open');
    assertBlocked(() => createTradePlan(db, input, deps), 'DAILY_TRADE_LIMIT');
    const other = fixture(); const expires = createTradePlan(other.db, other.input, deps);
    vi.setSystemTime(new Date('2026-10-14T14:00:00.000Z'));
    const snapshot = getPlanningSnapshot(other.db, { accountId: other.account.id, date: localDay() });
    expect(snapshot.trades.find(trade => trade.id === expires.id)?.status).toBe('expired'); expect(snapshot.discipline.tradesToday).toBe(0);
  });
  it('counts partial realized P&L once and blocks the daily loss threshold while ignoring floating P&L', () => {
    const { db, input, dailyInput } = fixture(); saveDailyPlan(db, { ...dailyInput, maxLossMinor: 5000 });
    const execution = actual(db, input.accountId, { status: 'open', closed: null, exit: null, pnl: -5000 });
    db.prepare('INSERT INTO broker_realizations(account_id,external_ticket,trade_id,pnl_minor,closed_at) VALUES (?,?,?,?,?)').run(input.accountId, 'partial', execution.id, -5000, now);
    expect(getPlanningSnapshot(db, { accountId: input.accountId, date: localDay() }).discipline.realizedPnlMinor).toBe(-5000);
    assertBlocked(() => createTradePlan(db, input, deps), 'DAILY_LOSS_LIMIT');
    db.prepare("UPDATE trades SET status='closed',closed_at=?,floating_pnl_minor=-999999 WHERE id=?").run('2026-10-14T12:15:00.000Z', execution.id);
    expect(getPlanningSnapshot(db, { accountId: input.accountId, date: localDay() }).discipline.realizedPnlMinor).toBe(-5000);
  });
});

describe('manual lifecycle and honest review metadata', () => {
  it.each(['manual', 'import'] as const)('starts and closes a %s-account plan, preserving immutable evidence and updating the ledger once', source => {
    const { db, input, account } = fixture(true, source); const plan = createTradePlan(db, input, deps);
    const opened = startManualTrade(db, revision(plan), deps);
    const closed = closeManualTrade(db, { ...review(opened, { notes: 'Finished', emotionRating: 4 }), exitPrice: 1.11, pnlMinor: 12345 }, deps);
    expect(closed).toMatchObject({ status: 'closed', pnlMinor: 12345, exitPrice: 1.11, notes: 'Finished', emotionRating: 4, needsReview: false });
    expect(closed.rules.every(rule => !rule.postHoc)).toBe(true);
    expect(getAccount(db, { id: account.id }).account.currentBalanceMinor).toBe(1_012_345);
    expect(() => closeManualTrade(db, { ...review(closed), exitPrice: 1.11, pnlMinor: 1 }, deps)).toThrow('INVALID_STATE');
    expect(() => reviewTrade(db, review(closed, { checkedRuleIds: [] }), deps)).toThrow('INVALID_STATE');
    expect(() => reviewTrade(db, review(closed, { strategyId: null }), deps)).toThrow('INVALID_STATE');
  });
  it('rejects MT5 manual starts/closes, stale revisions and renderer execution-field spoofing', () => {
    const { db, input } = fixture(true, 'mt5'); const plan = createTradePlan(db, input, deps);
    expect(() => startManualTrade(db, revision(plan), deps)).toThrow('BROKER_READ_ONLY');
    const execution = actual(db, input.accountId, { status: 'open', exit: null, closed: null });
    expect(() => closeManualTrade(db, { ...review(execution), exitPrice: 1.11, pnlMinor: 100 }, deps)).toThrow('BROKER_READ_ONLY');
    expect(() => reviewTrade(db, { ...review(execution), pnlMinor: 100 }, deps)).toThrow('VALIDATION_ERROR');
    const updated = reviewTrade(db, review(execution, { setup: 'Reviewed setup', screenshotId: 'screenshot-1' }), deps);
    expect(updated.needsReview).toBe(true);
    expect(() => reviewTrade(db, review(execution), deps)).toThrow('TRADE_CONFLICT');
  });
  it('blocks manual start when intervening withdrawals make frozen lots exceed current risk, including nonpositive balance', () => {
    const { db, input, account } = fixture(); const plan = createTradePlan(db, input, deps);
    db.prepare(`INSERT INTO transactions(id,account_id,type,amount_minor,occurred_at,created_at,updated_at) VALUES ('withdrawal',?,'withdrawal',500000,?,?,?)`).run(account.id, now, now, now);
    assertBlocked(() => startManualTrade(db, revision(plan), deps), 'MAX_RISK');
    expect(getTradeRecord(db, plan.id).status).toBe('planned');
    db.prepare("UPDATE transactions SET amount_minor=1000000 WHERE id='withdrawal'").run();
    assertBlocked(() => startManualTrade(db, revision(plan), deps), 'MAX_RISK');
  });
  it('records retrospective rules explicitly without removing unplanned flags and requires review essentials', () => {
    const { db, input, strategy } = fixture(); const execution = actual(db, input.accountId);
    const saved = reviewTrade(db, review(execution, { strategyId: strategy.id, checkedRuleIds: [strategy.rules[0].id], setup: 'Retrospective setup', screenshotId: 'screenshot-2', mistakeIds: ['mistake:fomo'] }), deps);
    expect(saved).toMatchObject({ isPlanned: false, needsReview: false, complianceFlags: ['UNPLANNED_TRADE'], mistakeIds: ['mistake:fomo'] });
    expect(saved.rules.every(rule => rule.postHoc)).toBe(true);
    expect(() => reviewTrade(db, review(saved, { mistakeIds: ['missing'] }), deps)).toThrow('VALIDATION_ERROR');
  });
});

describe('broker plan linking and unlinking', () => {
  it('merges into the plan ID, reparents execution evidence and realizations, then unlinks without duplicating P&L', () => {
    const { db, input, account } = fixture(true, 'mt5'); const plan = createTradePlan(db, input, deps);
    const execution = actual(db, account.id, { screenshot: 'screenshot-2', setup: 'Execution review' });
    db.prepare('INSERT INTO broker_realizations(account_id,external_ticket,trade_id,pnl_minor,closed_at) VALUES (?,?,?,?,?)').run(account.id, 'exit', execution.id, 20000, execution.closedAt);
    db.prepare(`INSERT INTO journal_entries(id,account_id,trade_id,entry_date,content,created_at,updated_at) VALUES ('journal',?,?,?,'Execution journal',?,?)`).run(account.id, execution.id, localDay(), now, now);
    db.prepare(`INSERT INTO drawings(id,account_id,trade_id,symbol,timeframe,kind,data_json,created_at,updated_at) VALUES ('drawing',?,?,'EURUSD','M15','line','{}',?,?)`).run(account.id, execution.id, now, now);
    db.prepare('INSERT INTO trade_mistakes(trade_id,mistake_id,created_at) VALUES (?,\'mistake:fomo\',?)').run(execution.id, now);
    const saved = link(db, execution, plan, { automatic: true });
    expect(saved).toMatchObject({ id: plan.id, status: 'closed', isPlanned: true, pnlMinor: 20000, externalTicket: execution.externalTicket, setup: plan.setup, screenshotId: plan.screenshotId, complianceFlags: [] });
    expect(() => getTradeRecord(db, execution.id)).toThrow('TRADE_NOT_FOUND');
    for (const table of ['broker_realizations', 'journal_entries', 'drawings', 'trade_mistakes']) expect(db.prepare(`SELECT trade_id FROM ${table}`).get()).toEqual({ trade_id: plan.id });
    expect(getAccount(db, { id: account.id }).account.currentBalanceMinor).toBe(1_020_000);
    const restored = unlinkTrade(db, revision(saved));
    expect(restored).toMatchObject({ id: plan.id, status: 'cancelled', isPlanned: true, pnlMinor: 0, externalTicket: null, screenshotId: 'screenshot-1' });
    const unlinked = getTradeRecord(db, execution.id);
    expect(unlinked).toMatchObject({ status: 'closed', isPlanned: false, pnlMinor: 20000, setup: 'Execution review', screenshotId: 'screenshot-2', complianceFlags: ['UNPLANNED_TRADE'] });
    expect(unlinked.rules.every(rule => rule.postHoc)).toBe(true);
    expect(db.prepare('SELECT match_suppressed FROM trades WHERE id=?').get(execution.id)).toEqual({ match_suppressed: 1 });
    expect(getAccount(db, { id: account.id }).account.currentBalanceMinor).toBe(1_020_000);
    expect(getPlanCandidates(db, account.id)).toEqual([]); expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('auto-links oversized original volume with warnings and accepts unknown historical stops without inventing removals', () => {
    const { db, input } = fixture(true, 'mt5'); const plan = createTradePlan(db, input, deps);
    const execution = actual(db, input.accountId, { lots: 0.1, sl: null, tp: null });
    const saved = link(db, execution, plan, { automatic: true, observation: { accountId: input.accountId, symbol: execution.symbol, side: execution.side,
      openedAt: execution.openedAt, entry: execution.entry, lots: 0.4, stopLoss: undefined, takeProfit: undefined } });
    expect(saved.complianceFlags).toEqual(['LOT_DEVIATION', 'OVERSIZED_LOT']);
    expect(saved.lots).toBe(0.1);
  });
  it('links canonical instrument aliases and late-synced execution only inside the original plan window', () => {
    const { db, input } = fixture(true, 'mt5'); const plan = createTradePlan(db, input, deps);
    const execution = actual(db, input.accountId, { symbol: 'EURUSD.pro' });
    vi.setSystemTime(new Date('2026-10-14T15:00:00.000Z'));
    expect(getPlanCandidates(db, input.accountId)[0].status).toBe('expired');
    const saved = link(db, execution, getTradeRecord(db, plan.id)); expect(saved.id).toBe(plan.id);
  });
  it.each([{ side: 'sell' }, { symbol: 'GBPUSD', instrumentId: 'instrument:GBPUSD' }, { opened: '2026-10-14T11:59:59.000Z' }, { opened: '2026-10-14T13:01:00.000Z', closed: '2026-10-14T14:00:00.000Z' }])('rejects incompatible execution without deleting either row: %j', overrides => {
    const { db, input } = fixture(true, 'mt5'); const plan = createTradePlan(db, input, deps), execution = actual(db, input.accountId, overrides);
    expect(() => link(db, execution, plan)).toThrow('LINK_NOT_ALLOWED');
    expect(getTradeRecord(db, plan.id)).toEqual(plan); expect(getTradeRecord(db, execution.id)).toEqual(execution);
  });
  it('rejects cross-account links, checks both revisions and allows explicit out-of-tolerance price links with evidence', () => {
    const { db, input } = fixture(true, 'mt5'); const plan = createTradePlan(db, input, deps);
    const other = createAccount(db, { name: 'Other', type: 'real', broker: '', currency: 'USD', startingBalanceMinor: 100000 }).account;
    expect(() => link(db, actual(db, other.id), plan)).toThrow('LINK_NOT_ALLOWED');
    const execution = actual(db, input.accountId, { entry: 1.101 });
    expect(() => link(db, execution, plan, { automatic: true })).toThrow('LINK_NOT_ALLOWED');
    expect(() => linkTrade(db, { ...revision(execution), planId: plan.id, expectedPlanUpdatedAt: '2020-01-01T00:00:00.000Z' })).toThrow('TRADE_CONFLICT');
    expect(link(db, execution, plan).complianceFlags).toContain('ENTRY_SLIPPAGE');
  });
  it('can unlink after strategy deletion without resurrecting deleted foreign keys', () => {
    const { db, input, strategy } = fixture(true, 'mt5'); const plan = createTradePlan(db, input, deps), execution = actual(db, input.accountId);
    const saved = link(db, execution, plan);
    deleteStrategy(db, { id: strategy.id, expectedUpdatedAt: strategy.updatedAt });
    const restored = unlinkTrade(db, revision(saved)); expect(restored.strategyId).toBeNull(); expect(restored.rules.every(rule => rule.ruleId === null)).toBe(true);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('preserves execution post-hoc evidence on linked review and restores plan-owned attachments on unlink', () => {
    const { db, input, account, strategy } = fixture(true, 'mt5'); const plan = createTradePlan(db, input, deps);
    const execution = actual(db, account.id);
    db.prepare(`INSERT INTO trade_rule_checks(id,trade_id,strategy_rule_id,rule_text,is_checked,is_required,post_hoc,created_at,updated_at)
      VALUES ('posthoc',?,?, 'Execution evidence',1,0,1,?,?)`).run(execution.id, strategy.rules[0].id, now, now);
    db.prepare(`INSERT INTO journal_entries(id,account_id,trade_id,entry_date,created_at,updated_at) VALUES ('plan-journal',?,?,?, ?,?)`).run(account.id, plan.id, localDay(), now, now);
    const merged = link(db, execution, plan);
    expect(merged.rules.find(rule => rule.text === 'Execution evidence')).toMatchObject({ postHoc: true, checked: true, ruleId: null });
    const reviewed = reviewTrade(db, review(merged), deps);
    expect(reviewed.rules.find(rule => rule.text === 'Execution evidence')).toMatchObject({ postHoc: true, checked: true });
    unlinkTrade(db, revision(reviewed));
    expect(db.prepare("SELECT trade_id FROM journal_entries WHERE id='plan-journal'").get()).toEqual({ trade_id: plan.id });
    expect(getTradeRecord(db, execution.id).rules.find(rule => rule.text === 'Execution evidence')).toBeDefined();
  });
});
