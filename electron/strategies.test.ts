import type Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ruleGroups, type Strategy, type StrategyInput, type StrategyUpdate } from '../shared/strategies.js';
import { openDatabase, runMigrations } from './db.js';
import { cloneStrategy, createStrategy, deleteStrategy, getStrategy, listStrategies, updateStrategy } from './strategies.js';
import { registerStrategiesIpc } from './ipc/strategies.js';

const ipc = vi.hoisted(() => ({ handlers: new Map<string, (event: object, request: unknown) => unknown>() }));
vi.mock('electron', () => ({ ipcMain: { handle: (channel: string, handler: (event: object, request: unknown) => unknown) => ipc.handlers.set(channel, handler) } }));
const connections: Database.Database[] = [];
const directories: string[] = [];
const at = '2026-10-01T00:00:00.000Z';
function connect(path = ':memory:') {
  const db = openDatabase(path); connections.push(db); return db;
}
function input(overrides: Partial<StrategyInput> = {}): StrategyInput {
  return { name: 'My setup', description: 'Original plan', markets: ['EURUSD'], timeframes: ['H1', 'M15'],
    rules: [{ text: 'Original structure', group: 'structure', required: true }, { text: 'Original risk', group: 'risk', required: false }], ...overrides };
}
function update(strategy: Strategy, overrides: Partial<StrategyUpdate> = {}): StrategyUpdate {
  return { id: strategy.id, expectedUpdatedAt: strategy.updatedAt, name: strategy.name, description: strategy.description,
    markets: strategy.markets, timeframes: strategy.timeframes,
    rules: strategy.rules.map(({ id, text, group, required }) => ({ id, text, group, required })), ...overrides };
}
function account(db: Database.Database, id = 'account', currency = 'USD') {
  db.prepare(`INSERT INTO accounts (id,name,broker,type,currency,starting_balance_minor,created_at,updated_at)
    VALUES (?,?,'','demo',?,100000,?,?)`).run(id, id, currency, at, at);
}
function trade(db: Database.Database, strategyId: string, id = 'trade', options: { accountId?: string; status?: 'open' | 'closed'; pnl?: number; risk?: number | null; session?: string | null } = {}) {
  const status = options.status ?? 'closed';
  db.prepare(`INSERT INTO trades (id,account_id,strategy_id,symbol,side,status,volume,entry_price,pnl_minor,opened_at,closed_at,created_at,updated_at,initial_risk_minor,session)
    VALUES (?,?,?,'EURUSD','buy',?,0.1,1.1,?,?,?,?,?,?,?)`).run(id, options.accountId ?? 'account', strategyId,
      status, options.pnl ?? 1000, at, status === 'closed' ? '2026-10-02T00:00:00.000Z' : null, at, at, options.risk ?? null, options.session ?? null);
}
afterEach(() => {
  ipc.handlers.clear(); vi.useRealTimers();
  for (const db of connections.splice(0)) if (db.open) db.close();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('strategy repository', () => {
  it('seeds protected templates with translated rules covering every group', () => {
    const db = connect();
    const templates = listStrategies(db).filter(row => row.templateKey !== null);
    expect(templates.map(row => row.templateKey).sort()).toEqual(['ict', 'ict-smc-h1', 'ict2', 'smc', 'snr', 'trend']);
    for (const template of templates) {
      const { strategy, stats } = getStrategy(db, { id: template.id });
      expect(strategy).toMatchObject({ isTemplate: true, ruleCount: template.templateKey === 'ict-smc-h1' ? 7 : template.templateKey === 'trend' ? 8 : template.templateKey === 'ict2' ? 11 : 10, requiredRuleCount: template.templateKey === 'ict-smc-h1' ? 7 : template.templateKey === 'trend' ? 8 : template.templateKey === 'ict2' ? 11 : 10 });
      expect(strategy.translations?.ru.name).toBeTruthy();
      expect(new Set(strategy.rules.map(rule => rule.group))).toEqual(new Set(ruleGroups));
      expect(strategy.rules.map(rule => rule.sortOrder)).toEqual(Array.from({length:strategy.ruleCount},(_,i)=>i));
      for (const rule of strategy.rules) {
        expect(rule.translations?.ru).toBe(rule.text);
        expect(rule.translations?.kk.length).toBeGreaterThan(20);
        expect(rule.translations?.ru).not.toBe(rule.translations?.kk);
      }
      expect(stats).toMatchObject({ tradeCount: 0, winRate: null, avgR: null, profitFactors: [] });
      expect(() => updateStrategy(db, update(strategy))).toThrow('TEMPLATE_READ_ONLY');
      expect(() => deleteStrategy(db, { id: strategy.id, expectedUpdatedAt: strategy.updatedAt })).toThrow('TEMPLATE_READ_ONLY');
    }
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });

  it('creates a trimmed custom strategy and permits an empty checklist and duplicate names', () => {
    const db = connect();
    const created = createStrategy(db, input({ name: '  My setup  ', description: '  Original plan  ' }));
    expect(created.strategy).toMatchObject({ name: 'My setup', description: 'Original plan', isTemplate: false, templateKey: null,
      translations: null, ruleCount: 2, requiredRuleCount: 1 });
    expect(created.strategy.rules.map(rule => rule.translations)).toEqual([null, null]);
    expect(createStrategy(db, input({ rules: [] })).strategy).toMatchObject({ name: 'My setup', ruleCount: 0, requiredRuleCount: 0 });
    expect(listStrategies(db)).toHaveLength(10);
  });

  it.each(['ru', 'kk', 'en'] as const)('clones template text in %s into independently editable rows with no trade history', language => {
    const db = connect(), original = getStrategy(db, { id: 'strategy:template:ict' }).strategy;
    account(db); trade(db, original.id);
    const cloned = cloneStrategy(db, { id: original.id, expectedUpdatedAt: original.updatedAt, language });
    expect(cloned.strategy.id).not.toBe(original.id);
    expect(cloned.strategy).toMatchObject({ isTemplate: false, templateKey: null, translations: null,
      description: original.translations![language].description, markets: original.markets, timeframes: original.timeframes });
    expect(cloned.strategy.name).toContain(original.translations![language].name);
    expect(cloned.strategy.rules.map(rule => rule.text)).toEqual(original.rules.map(rule => rule.translations![language]));
    expect(cloned.strategy.rules.every(rule => !original.rules.some(old => old.id === rule.id) && rule.translations === null)).toBe(true);
    expect(cloned.stats.tradeCount).toBe(0);
    const edited = updateStrategy(db, update(cloned.strategy, { name: 'Personal plan' }));
    expect(edited.strategy.name).toBe('Personal plan');
    expect(getStrategy(db, { id: original.id }).strategy).toEqual(original);
  });

  it('clones a custom strategy with an explicit name and respects source revision', () => {
    const db = connect(), source = createStrategy(db, input({ name: 'x'.repeat(100) })).strategy;
    const copy = cloneStrategy(db, { id: source.id, expectedUpdatedAt: source.updatedAt, language: 'kk', name: 'Copy' });
    expect(copy.strategy.name).toBe('Copy');
    expect(copy.strategy.rules.map(rule => rule.text)).toEqual(source.rules.map(rule => rule.text));
    expect(cloneStrategy(db, { id: source.id, expectedUpdatedAt: source.updatedAt, language: 'kk' }).strategy.name).toHaveLength(100);
    updateStrategy(db, update(source, { name: 'Changed' }));
    expect(() => cloneStrategy(db, { id: source.id, expectedUpdatedAt: source.updatedAt, language: 'kk' })).toThrow('STRATEGY_CONFLICT');
  });

  it('retains rule IDs while editing/reordering and preserves historical text when rules are removed', () => {
    const db = connect(), before = createStrategy(db, input()).strategy;
    account(db); trade(db, before.id);
    before.rules.forEach((rule, index) => db.prepare(`INSERT INTO trade_rule_checks
      (id,trade_id,strategy_rule_id,rule_text,is_checked,created_at,updated_at) VALUES (?, 'trade', ?, ?, 1, ?, ?)`)
      .run(`check${index}`, rule.id, rule.text, at, at));
    const saved = updateStrategy(db, update(before, { rules: [
      { text: 'New optional confirmation', group: 'entryTrigger', required: false },
      { id: before.rules[0].id, text: 'Edited structure', group: 'htfBias', required: true },
    ] })).strategy;
    expect(saved.rules[1]).toMatchObject({ id: before.rules[0].id, text: 'Edited structure', group: 'htfBias', sortOrder: 1 });
    expect(saved.rules[0].id).not.toBe(before.rules[1].id);
    expect(db.prepare('SELECT strategy_rule_id, rule_text, is_checked FROM trade_rule_checks ORDER BY id').all()).toEqual([
      { strategy_rule_id: before.rules[0].id, rule_text: 'Original structure', is_checked: 1 },
      { strategy_rule_id: null, rule_text: 'Original risk', is_checked: 1 },
    ]);
    expect(getStrategy(db, { id: saved.id }).stats.tradeCount).toBe(1);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });

  it('deletes a custom strategy while preserving trades and historical checklist snapshots', () => {
    const db = connect(), strategy = createStrategy(db, input()).strategy;
    account(db); trade(db, strategy.id);
    db.prepare(`INSERT INTO trade_rule_checks (id,trade_id,strategy_rule_id,rule_text,created_at,updated_at)
      VALUES ('check','trade',?,'Recorded wording',?,?)`).run(strategy.rules[0].id, at, at);
    expect(deleteStrategy(db, { id: strategy.id, expectedUpdatedAt: strategy.updatedAt })).toEqual({ id: strategy.id });
    expect(db.prepare('SELECT strategy_id, pnl_minor FROM trades WHERE id = ?').get('trade')).toEqual({ strategy_id: null, pnl_minor: 1000 });
    expect(db.prepare('SELECT strategy_rule_id, rule_text FROM trade_rule_checks').get()).toEqual({ strategy_rule_id: null, rule_text: 'Recorded wording' });
    expect(db.prepare('SELECT count(*) AS n FROM strategy_rules WHERE strategy_id = ?').get(strategy.id)).toEqual({ n: 0 });
    expect(() => getStrategy(db, { id: strategy.id })).toThrow('STRATEGY_NOT_FOUND');
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });

  it('rejects stale edits/deletes and advances revision with a frozen or reversed clock', () => {
    const db = connect(), original = createStrategy(db, input()).strategy;
    vi.useFakeTimers(); vi.setSystemTime(new Date('2000-01-01T00:00:00.000Z'));
    const first = updateStrategy(db, update(original, { name: 'Latest' })).strategy;
    expect(Date.parse(first.updatedAt)).toBe(Date.parse(original.updatedAt) + 1);
    expect(() => updateStrategy(db, update(original, { name: 'Lost edit' }))).toThrow('STRATEGY_CONFLICT');
    expect(() => deleteStrategy(db, { id: original.id, expectedUpdatedAt: original.updatedAt })).toThrow('STRATEGY_CONFLICT');
    expect(getStrategy(db, { id: first.id }).strategy).toEqual(first);
  });

  it('rejects duplicate, foreign and invented rule IDs without replacing or deleting any rules', () => {
    const db = connect(), mine = createStrategy(db, input()).strategy, other = createStrategy(db, input()).strategy;
    const original = getStrategy(db, { id: mine.id });
    const first = update(mine).rules[0];
    for (const rules of [[first, first], [{ ...first, id: other.rules[0].id }], [{ ...first, id: 'missing-rule' }]]) {
      expect(() => updateStrategy(db, update(mine, { name: 'Should not persist', rules }))).toThrow('VALIDATION_ERROR');
      expect(getStrategy(db, { id: mine.id })).toEqual(original);
    }
    expect(() => createStrategy(db, input({ rules: [first] }))).toThrow('VALIDATION_ERROR');
  });

  it('rolls back metadata and all rule mutations when a later insert fails', () => {
    const db = connect(), before = createStrategy(db, input()).strategy;
    db.exec(`CREATE TRIGGER reject_test_rule BEFORE INSERT ON strategy_rules WHEN NEW.text = 'FAIL' BEGIN SELECT RAISE(ABORT, 'Test failure'); END`);
    expect(() => updateStrategy(db, update(before, { name: 'Should roll back', rules: [{ text: 'FAIL', group: 'risk', required: true }] }))).toThrow('Test failure');
    expect(getStrategy(db, { id: before.id }).strategy).toEqual(before);
    expect(() => createStrategy(db, input({ rules: [{ text: 'FAIL', group: 'risk', required: true }] }))).toThrow('Test failure');
    expect(listStrategies(db).filter(strategy => !strategy.isTemplate)).toHaveLength(1);
  });

  it('computes statistics for this strategy, separating currencies and detecting unrecorded sessions', () => {
    const db = connect(), strategy = createStrategy(db, input()).strategy, other = createStrategy(db, input()).strategy;
    account(db); account(db, 'eur', 'EUR');
    trade(db, strategy.id, 'usd-win', { pnl: 2000, risk: 1000, session: 'london' });
    trade(db, strategy.id, 'usd-loss', { pnl: -1000, risk: 1000, session: 'london' });
    trade(db, strategy.id, 'eur-win', { accountId: 'eur', pnl: 500 });
    trade(db, strategy.id, 'open', { status: 'open', pnl: 9000 });
    trade(db, other.id, 'unrelated', { pnl: 9999 });
    const stats = getStrategy(db, { id: strategy.id }).stats;
    expect(stats).toMatchObject({ tradeCount: 3, openTradeCount: 1, wins: 2, losses: 1, breakeven: 0,
      avgR: 0.5, rSampleCount: 2, bestSession: { session: 'asia', winRate: 100, tradeCount: 1 }, missingSessionCount: 0 });
    expect(stats.winRate).toBeCloseTo(200 / 3);
    expect(stats.profitFactors).toEqual(expect.arrayContaining([
      { currency: 'USD', tradeCount: 2, grossProfitMinor: 2000, grossLossMinor: 1000, profitFactor: 2, state: 'finite' },
      { currency: 'EUR', tradeCount: 1, grossProfitMinor: 500, grossLossMinor: 0, profitFactor: null, state: 'noLosses' },
    ]));
  });

  it('persists edits and clones across reopen without reseeding over them', () => {
    const directory = mkdtempSync(join(tmpdir(), 'traderapp-strategies-')); directories.push(directory);
    const path = join(directory, 'test.sqlite'), db = connect(path);
    const template = getStrategy(db, { id: 'strategy:template:snr' }).strategy;
    const cloned = cloneStrategy(db, { id: template.id, expectedUpdatedAt: template.updatedAt, language: 'kk' }).strategy;
    const saved = updateStrategy(db, update(cloned, { name: 'Saved plan', rules: [] }));
    db.close();
    const reopened = connect(path); runMigrations(reopened);
    expect(getStrategy(reopened, { id: saved.strategy.id })).toEqual(saved);
    expect(listStrategies(reopened).filter(strategy => strategy.isTemplate)).toHaveLength(8);
    expect(reopened.prepare('SELECT count(*) AS n FROM strategy_rules').get()).toEqual({ n: 72 });
  });

  it.each([
    null, [], {}, 'strategy', { ...input(), extra: true }, { ...input(), isTemplate: true },
    input({ name: '' }), input({ name: 'x'.repeat(101) }), input({ description: 'x'.repeat(10001) }),
    input({ markets: ['EURUSD', 'eurusd'] }), input({ timeframes: [''] }), input({ markets: ['x'.repeat(41)] }),
    input({ markets: new Array(1) }), input({ rules: new Array(1) }),
    input({ markets: Array.from({ length: 21 }, (_, index) => String(index)) }),
    input({ rules: [{ text: '', group: 'risk', required: true }] }),
    input({ rules: [{ text: 'x'.repeat(2001), group: 'risk', required: true }] }),
    { ...input(), rules: [{ text: 'Rule', group: 'unknown', required: true }] },
    { ...input(), rules: [{ text: 'Rule', group: 'risk', required: 1 }] },
    { ...input(), rules: [{ text: 'Rule', group: 'risk', required: true, extra: true }] },
    { ...input(), rules: Array.from({ length: 101 }, () => ({ text: 'Rule', group: 'risk', required: true })) },
  ])('rejects malformed custom strategy payloads without writes: %j', request => {
    const db = connect();
    expect(() => createStrategy(db, request)).toThrow('VALIDATION_ERROR');
    expect(listStrategies(db)).toHaveLength(8);
  });

  it('strictly validates revisions, clone locale, identifiers and list/get payloads', () => {
    const db = connect(), strategy = createStrategy(db, input()).strategy;
    for (const request of [null, {}, { id: '' }, { id: strategy.id, extra: true }, { id: 'x'.repeat(101) }, { id: 'a\0b' }]) {
      expect(() => getStrategy(db, request)).toThrow('VALIDATION_ERROR');
    }
    expect(() => listStrategies(db, {})).toThrow('VALIDATION_ERROR');
    expect(() => getStrategy(db, { id: "'; DROP TABLE strategies; --" })).toThrow('STRATEGY_NOT_FOUND');
    for (const expectedUpdatedAt of ['', null, '2026-01-01', '2026-02-30T00:00:00.000Z']) {
      expect(() => updateStrategy(db, { ...update(strategy), expectedUpdatedAt })).toThrow('VALIDATION_ERROR');
      expect(() => deleteStrategy(db, { id: strategy.id, expectedUpdatedAt })).toThrow('VALIDATION_ERROR');
    }
    expect(() => cloneStrategy(db, { id: strategy.id, expectedUpdatedAt: strategy.updatedAt, language: 'fr' })).toThrow('VALIDATION_ERROR');
    expect(() => cloneStrategy(db, { id: strategy.id, expectedUpdatedAt: strategy.updatedAt, language: 'ru', name: '' })).toThrow('VALIDATION_ERROR');
  });
});

describe('strategy IPC boundary', () => {
  it('returns typed results for CRUD/clone and rejects template edits', () => {
    const db = connect(); registerStrategiesIpc(db, () => true);
    const invoke = (channel: string, request: unknown) => ipc.handlers.get(channel)!({}, request);
    expect(invoke('strategies:list', undefined)).toHaveLength(8);
    expect(invoke('strategies:create', null)).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    expect(invoke('strategies:get', { id: 'missing' })).toEqual({ ok: false, error: 'STRATEGY_NOT_FOUND' });
    const template = getStrategy(db, { id: 'strategy:template:smc' }).strategy;
    expect(invoke('strategies:delete', { id: template.id, expectedUpdatedAt: template.updatedAt })).toEqual({ ok: false, error: 'TEMPLATE_READ_ONLY' });
    expect(invoke('strategies:clone', { id: template.id, expectedUpdatedAt: template.updatedAt, language: 'ru' })).toMatchObject({ ok: true, value: { strategy: { isTemplate: false } } });
    expect(invoke('strategies:create', input())).toMatchObject({ ok: true, value: { strategy: { name: 'My setup' } } });
  });
  it('sanitizes unexpected errors and checks sender trust before reads and writes', () => {
    const db = connect(); registerStrategiesIpc(db, () => false);
    expect(() => ipc.handlers.get('strategies:list')!({}, undefined)).toThrow('Untrusted IPC sender');
    expect(() => ipc.handlers.get('strategies:create')!({}, input())).toThrow('Untrusted IPC sender');
    expect(listStrategies(db)).toHaveLength(8);
    registerStrategiesIpc(db, () => true); db.close();
    expect(ipc.handlers.get('strategies:create')!({}, input())).toEqual({ ok: false, error: 'STRATEGY_SAVE_FAILED' });
    expect(ipc.handlers.get('strategies:get')!({}, { id: 'anything' })).toEqual({ ok: false, error: 'STRATEGY_SAVE_FAILED' });
  });
});
