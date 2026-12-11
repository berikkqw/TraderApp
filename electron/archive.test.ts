import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSessionSettings, emptyArchiveFilters, type ArchiveExecutionUpdate, type ArchiveQuery, type ArchiveTrade } from '../shared/archive.js';
import { createAccount, getAccount } from './accounts.js';
import { openDatabase, runMigrations } from './db.js';
import { migrations } from './migrations/index.js';
import { createStrategy } from './strategies.js';
import { getSettings, setSetting } from './settings.js';
import { getTradeRecord } from './trade-plans.js';
import { deleteArchiveTrade, exportArchiveCsv, getArchiveTrade, getSessionSettings, listArchive, setSessionSettings, tagTradeMistakes, updateArchiveExecution } from './archive.js';
import { createMistake, deleteMistake, listMistakes, updateMistake, validateTradeMistakeIds } from './mistakes.js';

const connections: Database.Database[] = [];
const now = '2026-11-01T12:00:00.000Z';
const query = (patch: Partial<ArchiveQuery> = {}): ArchiveQuery => ({ filters: { ...emptyArchiveFilters }, sortBy: 'date', sortDirection: 'desc', page: 1, pageSize: 25, trendPeriod: 'week', ...patch });
const filtered = (filters: Partial<ArchiveQuery['filters']>, patch: Partial<ArchiveQuery> = {}) => query({ ...patch, filters: { ...emptyArchiveFilters, ...filters } });
function connect() { const db = openDatabase(':memory:'); connections.push(db); return db; }
function account(db: Database.Database, currency = 'USD', name = 'Account') { return createAccount(db, { name, type: 'demo', broker: '', currency, startingBalanceMinor: 100000 }).account; }
function fixture() { const db = connect(), owner = account(db); return { db, owner }; }
function revision(value: { id: string; updatedAt: string }) { return { id: value.id, expectedUpdatedAt: value.updatedAt }; }
function trade(db: Database.Database, accountId: string, override: Record<string, unknown> = {}): string {
  const row = { id: randomUUID(), accountId, symbol: 'EURUSD', side: 'buy', status: 'closed', source: 'manual', strategyId: null,
    entry: 1.1, sl: 1.09, tp: 1.12, exit: 1.12, lots: 0.1, pnl: 1000, risk: 500, session: null,
    openedAt: '2026-10-10T08:30:00.000Z', closedAt: '2026-10-10T10:00:00.000Z', createdAt: '2026-10-10T08:00:00.000Z', ...override };
  db.prepare(`INSERT INTO trades(id,account_id,symbol,side,status,source,strategy_id,entry_price,stop_loss,take_profit,exit_price,volume,pnl_minor,initial_risk_minor,session,opened_at,closed_at,created_at,updated_at)
    VALUES (@id,@accountId,@symbol,@side,@status,@source,@strategyId,@entry,@sl,@tp,@exit,@lots,@pnl,@risk,@session,@openedAt,@closedAt,@createdAt,@createdAt)`).run(row);
  return row.id;
}
function execution(item: ArchiveTrade, patch: Partial<ArchiveExecutionUpdate> = {}): ArchiveExecutionUpdate {
  return { ...revision(item), entry: item.entry, stopLoss: item.stopLoss, takeProfit: item.takeProfit, exitPrice: item.exitPrice!, lots: item.lots,
    pnlMinor: item.pnlMinor, openedAt: item.openedAt, closedAt: item.closedAt, initialRiskMinor: item.initialRiskMinor, ...patch };
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(now)); });
afterEach(() => { vi.useRealTimers(); for (const db of connections.splice(0)) if (db.open) db.close(); });

describe('archive migration and settings', () => {
  it('upgrades existing records and preserves visibility, tags and unrelated settings across reruns', () => {
    const db = openDatabase(':memory:', migrations.slice(0, 6)); connections.push(db);
    const owner = account(db), id = trade(db, owner.id);
    db.prepare('INSERT INTO trade_mistakes(trade_id,mistake_id,created_at) VALUES (?,?,?)').run(id, 'mistake:fomo', now);
    setSetting(db, { key: 'language', value: 'kk' }); runMigrations(db);
    expect(getArchiveTrade(db, { id }).mistakeIds).toEqual(['mistake:fomo']);
    expect(getSessionSettings(db)).toEqual(defaultSessionSettings);
    const changed = { ...defaultSessionSettings, utcOffsetMinutes: 300 };
    setSessionSettings(db, changed); runMigrations(db);
    expect(getSessionSettings(db)).toEqual(changed); expect(getSettings(db).language).toBe('kk');
    expect(listMistakes(db)).toHaveLength(6); expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('validates fixed-offset settings without mutating current values', () => {
    const db = connect();
    for (const value of [{ ...defaultSessionSettings, utcOffsetMinutes: 841 }, { ...defaultSessionSettings, utcOffsetMinutes: 5.5 },
      { ...defaultSessionSettings, asia: { enabled: 'true', startMinute: 0, endMinute: 540 } },
      { ...defaultSessionSettings, asia: { enabled: false, startMinute: 0, endMinute: 0 } }, { ...defaultSessionSettings, extra: true }]) expect(() => setSessionSettings(db, value)).toThrow('VALIDATION_ERROR');
    expect(getSessionSettings(db)).toEqual(defaultSessionSettings);
    expect(() => getSessionSettings(db, null)).toThrow('VALIDATION_ERROR');
  });
});

describe('archive filtering, sorting and full-set analytics', () => {
  it('excludes open/planned records and computes totals before pagination', () => {
    const { db, owner } = fixture();
    const a = trade(db, owner.id, { pnl: 1000 }), b = trade(db, owner.id, { pnl: -300, closedAt: '2026-10-11T10:00:00.000Z' });
    trade(db, owner.id, { pnl: 0, closedAt: '2026-10-12T10:00:00.000Z', risk: null });
    trade(db, owner.id, { status: 'open', closedAt: null, pnl: 500 }); trade(db, owner.id, { status: 'planned', closedAt: null });
    tagTradeMistakes(db, { ...revision(getTradeRecord(db, b)), mistakeIds: ['mistake:fomo', 'mistake:moved_sl'] });
    const result = listArchive(db, query({ pageSize: 1, page: 2 }));
    expect(result.total).toBe(3); expect(result.trades.map(row => row.id)).toEqual([b]);
    expect(result.calendar?.days.reduce((sum,day)=>sum+day.total,0)).toBe(3);
    expect(result.performance).toMatchObject({ tradeCount: 3, wins: 1, losses: 1, breakeven: 1, rSampleCount: 2, avgR: 0.7 });
    expect(result.performance.currencies[0]).toMatchObject({ totalPnlMinor: 700, maxDrawdownMinor: 300 });
    expect(result.mistakes.withMistakes.tradeCount).toBe(1); expect(result.mistakes.frequencies).toHaveLength(2);
    const last = listArchive(db, query({ pageSize: 1, page: 999 })); expect(last.page).toBe(3); expect(last.trades[0].id).toBe(a);
  });
  it('validates calendar navigation and keeps calendar previews within the account and result filters',()=>{
    const {db,owner}=fixture(),other=account(db);
    const included=trade(db,owner.id,{pnl:-100});
    trade(db,owner.id,{pnl:100});trade(db,other.id,{pnl:-100});
    const result=listArchive(db,filtered({accountId:owner.id,result:'loss'},{calendarMonth:'2026-10'}));
    expect(result.calendar?.days.flatMap(day=>day.trades.map(row=>row.id))).toEqual([included]);
    expect(listArchive(db,query({calendarMonth:'2026-09'})).calendar?.days).toEqual([]);
    for(const month of ['2026-13','2026-1','1899-12','',null,42])expect(()=>listArchive(db,{...query(),calendarMonth:month})).toThrow('VALIDATION_ERROR');
  });
  it('combines account, strategy, symbol, result, session and mistake filters with exact binding', () => {
    const { db, owner } = fixture(), second = account(db, 'EUR', 'Second');
    const strategy = createStrategy(db, { name: 'Filter strategy', description: '', markets: [], timeframes: [], rules: [] }).strategy;
    const expected = trade(db, owner.id, { strategyId: strategy.id, pnl: -400 });
    trade(db, second.id, { strategyId: strategy.id, pnl: -300 }); trade(db, owner.id, { strategyId: strategy.id, symbol: 'GBPUSD', pnl: -200 });
    trade(db, owner.id, { pnl: -100 }); trade(db, owner.id, { strategyId: strategy.id, pnl: 100 });
    tagTradeMistakes(db, { ...revision(getTradeRecord(db, expected)), mistakeIds: ['mistake:fomo'] });
    const result = listArchive(db, filtered({ accountId: owner.id, strategyId: strategy.id, symbol: 'EURUSD', result: 'loss', session: 'overlap', mistakeId: 'mistake:fomo' }));
    expect(result.trades.map(row => row.id)).toEqual([expected]); expect(result.performance.tradeCount).toBe(1);
    expect(listArchive(db, filtered({ strategyId: '__none__' })).total).toBe(1);
    expect(listArchive(db, filtered({ symbol: "EURUSD' OR 1=1 --" })).total).toBe(0);
  });
  it('uses inclusive close dates in the configured offset and preserves recorded sessions', () => {
    const { db, owner } = fixture(); setSessionSettings(db, { ...defaultSessionSettings, utcOffsetMinutes: 300 });
    trade(db, owner.id, { openedAt: '2026-10-09T00:00:00.000Z', closedAt: '2026-10-09T18:59:59.999Z' });
    const first = trade(db, owner.id, { openedAt: '2026-10-09T00:00:00.000Z', closedAt: '2026-10-09T19:00:00.000Z' });
    const last = trade(db, owner.id, { closedAt: '2026-10-10T18:59:59.999Z', session: 'other' });
    trade(db, owner.id, { closedAt: '2026-10-10T19:00:00.000Z' });
    const result = listArchive(db, filtered({ dateFrom: '2026-10-10', dateTo: '2026-10-10' }, { sortDirection: 'asc' }));
    expect(result.trades.map(row => row.id)).toEqual([first, last]);
    expect(result.trades[0]).toMatchObject({ session: 'asia', sessionSource: 'auto' });
    expect(result.trades[1]).toMatchObject({ session: 'other', sessionSource: 'recorded' });
  });
  it('sorts all allowed columns with deterministic ties and puts unavailable R last in both directions', () => {
    const { db, owner } = fixture();
    const high = trade(db, owner.id, { pnl: 2000 }), low = trade(db, owner.id, { pnl: -1000 }), missing = trade(db, owner.id, { risk: null });
    expect(listArchive(db, query({ sortBy: 'rMultiple' })).trades.map(row => row.id)).toEqual([high, low, missing]);
    expect(listArchive(db, query({ sortBy: 'rMultiple', sortDirection: 'asc' })).trades.map(row => row.id)).toEqual([low, high, missing]);
    for (const sortBy of ['date', 'account', 'symbol', 'side', 'strategy', 'pnl', 'lots', 'session'] as const) {
      const first = listArchive(db, query({ sortBy })).trades.map(row => row.id);
      expect(listArchive(db, query({ sortBy })).trades.map(row => row.id)).toEqual(first);
    }
  });
  it('localizes built-in strategy names and keeps currencies separate', () => {
    const { db, owner } = fixture(), eur = account(db, 'EUR');
    const builtin = db.prepare("SELECT id FROM strategies WHERE template_key='smc'").get() as { id: string };
    const id = trade(db, owner.id, { strategyId: builtin.id }); trade(db, eur.id, { pnl: -500 });
    const ru = getArchiveTrade(db, { id }).strategyName; setSetting(db, { key: 'language', value: 'kk' });
    expect(getArchiveTrade(db, { id }).strategyName).not.toBe(ru);
    expect(listArchive(db, query()).performance.currencies).toEqual(expect.arrayContaining([expect.objectContaining({ currency: 'USD', totalPnlMinor: 1000 }), expect.objectContaining({ currency: 'EUR', totalPnlMinor: -500 })]));
  });
  it('strictly rejects malformed queries and references', () => {
    const db = connect();
    const bad = [null, {}, query({ page: 0 }), query({ pageSize: 101 }), query({ page: 1.5 }), { ...query(), extra: true },
      query({ sortBy: 'pnl; DROP TABLE trades' as never }), filtered({ dateFrom: '2026-02-30' }), filtered({ dateFrom: '2026-10-11', dateTo: '2026-10-10' }),
      filtered({ session: 'us' as never }), filtered({ result: 'profit' as never }), filtered({ accountId: '' }), { ...query(), filters: {} }];
    for (const value of bad) expect(() => listArchive(db, value)).toThrow('VALIDATION_ERROR');
    expect(() => getArchiveTrade(db, { id: 'missing' })).toThrow('TRADE_NOT_FOUND');
    expect(() => getArchiveTrade(db, { id: 'missing', extra: true })).toThrow('VALIDATION_ERROR');
  });
});

describe('archive execution corrections and removal', () => {
  it('corrects only manual execution and advances revisions within the same millisecond', () => {
    const { db, owner } = fixture(), id = trade(db, owner.id), original = getArchiveTrade(db, { id });
    const changed = updateArchiveExecution(db, execution(original, { entry: 1.102, pnlMinor: -250, initialRiskMinor: 400 }));
    expect(changed).toMatchObject({ entry: 1.102, pnlMinor: -250, initialRiskMinor: 400, rMultiple: -0.625 });
    expect(getAccount(db, { id: owner.id }).account.currentBalanceMinor).toBe(99750);
    expect(() => updateArchiveExecution(db, execution(original))).toThrow('TRADE_CONFLICT');
    const again = updateArchiveExecution(db, execution(changed)); expect(again.updatedAt > changed.updatedAt).toBe(true);
  });
  it('protects broker/import execution, MT5-account manual rows and realization-backed rows', () => {
    const { db, owner } = fixture();
    for (const source of ['mt5', 'import']) {
      const value = getArchiveTrade(db, { id: trade(db, owner.id, { source }) });
      expect(value.executionEditable).toBe(false); expect(() => updateArchiveExecution(db, execution(value))).toThrow('BROKER_READ_ONLY');
    }
    const id = trade(db, owner.id);
    db.prepare('INSERT INTO broker_realizations(account_id,external_ticket,trade_id,pnl_minor,closed_at) VALUES (?,?,?,?,?)').run(owner.id, 'deal', id, 1000, '2026-10-10T10:00:00.000Z');
    expect(() => updateArchiveExecution(db, execution(getArchiveTrade(db, { id })))).toThrow('BROKER_READ_ONLY');
    db.prepare("UPDATE accounts SET source='mt5' WHERE id=?").run(owner.id);
    const other = getArchiveTrade(db, { id: trade(db, owner.id) }); expect(other.executionEditable).toBe(false);
    expect(() => updateArchiveExecution(db, execution(other))).toThrow('BROKER_READ_ONLY');
  });
  it('preserves frozen planned risk/window/snapshots and appends compliance evidence', () => {
    const { db, owner } = fixture(), id = trade(db, owner.id);
    db.prepare(`UPDATE trades SET is_planned=1,plan_entry=1.1,plan_sl=1.09,plan_tp=1.12,plan_lots=.1,entry_tolerance=.001,lot_deviation_percent=5,
      valid_until='2026-10-10T09:00:00.000Z',plan_snapshot_json='{"original":true}',compliance_flags_json='["DAILY_LOSS_LIMIT"]' WHERE id=?`).run(id);
    const original = getArchiveTrade(db, { id });
    expect(() => updateArchiveExecution(db, execution(original, { initialRiskMinor: 1 }))).toThrow('VALIDATION_ERROR');
    for (const openedAt of ['2026-10-10T07:59:59.999Z', '2026-10-10T09:00:00.001Z']) expect(() => updateArchiveExecution(db, execution(original, { openedAt }))).toThrow('VALIDATION_ERROR');
    const changed = updateArchiveExecution(db, execution(original, { lots: .2, stopLoss: null, entry: 1.102 }));
    expect(changed.complianceFlags).toEqual(expect.arrayContaining(['DAILY_LOSS_LIMIT', 'OVERSIZED_LOT', 'LOT_DEVIATION', 'SL_REMOVED', 'ENTRY_SLIPPAGE']));
    expect(changed).toMatchObject({ initialRiskMinor: 500, planEntry: 1.1, planSl: 1.09, planLots: .1 });
    expect(db.prepare('SELECT plan_snapshot_json FROM trades WHERE id=?').get(id)).toEqual({ plan_snapshot_json: '{"original":true}' });
  });
  it('rejects invalid execution fields atomically', () => {
    const { db, owner } = fixture(), id = trade(db, owner.id), original = getArchiveTrade(db, { id });
    for (const patch of [{ entry: 0 }, { lots: Infinity }, { stopLoss: 0 }, { pnlMinor: 0.5 }, { initialRiskMinor: 0 },
      { closedAt: '2026-02-30T12:00:00.000Z' }, { closedAt: '2026-10-01T00:00:00.000Z' }, { closedAt: '2026-12-01T00:00:00.000Z' }, { openedAt: '2026-10-01T00:00:00' }, { extra: 1 }]) {
      expect(() => updateArchiveExecution(db, { ...execution(original), ...patch })).toThrow('VALIDATION_ERROR');
    }
    expect(getArchiveTrade(db, { id })).toEqual(original);
  });
  it('soft-removes every source while preserving ledger, tags, evidence and broker identities', () => {
    const { db, owner } = fixture();
    for (const source of ['manual', 'import', 'mt5']) {
      const id = trade(db, owner.id, { source });
      db.prepare('UPDATE trades SET external_ticket=?,screenshot_id=? WHERE id=?').run(`ticket-${source}`, 'image', id);
      tagTradeMistakes(db, { ...revision(getTradeRecord(db, id)), mistakeIds: ['mistake:fomo'] });
      const before = getAccount(db, { id: owner.id }).account.currentBalanceMinor, item = getArchiveTrade(db, { id });
      expect(() => deleteArchiveTrade(db, { ...revision(item), expectedUpdatedAt: '2020-01-01T00:00:00.000Z' })).toThrow('TRADE_CONFLICT');
      expect(deleteArchiveTrade(db, revision(item))).toEqual({ id });
      expect(getAccount(db, { id: owner.id }).account.currentBalanceMinor).toBe(before);
      expect(() => getArchiveTrade(db, { id })).toThrow('TRADE_NOT_FOUND');
      expect(db.prepare('SELECT archive_deleted_at,match_suppressed,external_ticket,screenshot_id FROM trades WHERE id=?').get(id))
        .toMatchObject({ archive_deleted_at: expect.any(String), match_suppressed: 1, external_ticket: `ticket-${source}`, screenshot_id: 'image' });
      expect(getTradeRecord(db, id).mistakeIds).toEqual(['mistake:fomo']);
    }
    expect(listArchive(db, query()).total).toBe(0); expect(listArchive(db, query()).performance.tradeCount).toBe(0); expect(exportArchiveCsv(db, query()).count).toBe(0);
  });
});

describe('mistake definitions and historical tagging', () => {
  it('creates, renames and retires localized mistakes with optimistic revisions', () => {
    const db = connect(), original = createMistake(db, { nameRu: 'Новая ошибка', nameKk: 'Жаңа қате' });
    expect(original).toMatchObject({ isDefault: false, retiredAt: null, usageCount: 0 });
    const updated = updateMistake(db, { ...revision(original), nameRu: 'Исправленное название', nameKk: 'Түзетілген атау' });
    expect(updated.updatedAt > original.updatedAt).toBe(true);
    expect(() => updateMistake(db, { ...revision(original), nameRu: 'Другое', nameKk: 'Басқа' })).toThrow('MISTAKE_CONFLICT');
    expect(() => deleteMistake(db, revision(original))).toThrow('MISTAKE_CONFLICT');
    deleteMistake(db, revision(updated)); const retired = listMistakes(db).find(item => item.id === original.id)!;
    expect(retired.retiredAt).not.toBeNull(); expect(retired.updatedAt > updated.updatedAt).toBe(true);
    expect(() => updateMistake(db, { ...revision(retired), nameRu: 'Другое', nameKk: 'Басқа' })).toThrow('MISTAKE_RETIRED');
  });
  it('rejects duplicate names, invalid inputs and missing definitions without side effects', () => {
    const db = connect(), first = createMistake(db, { nameRu: 'Название', nameKk: 'Атауы' });
    expect(() => createMistake(db, { nameRu: ' НАЗВАНИЕ ', nameKk: 'Басқа' })).toThrow('DUPLICATE_MISTAKE');
    expect(() => createMistake(db, { nameRu: 'Другое', nameKk: 'АТАУЫ' })).toThrow('DUPLICATE_MISTAKE');
    for (const value of [null, {}, { nameRu: '', nameKk: 'Қате' }, { nameRu: 'x'.repeat(101), nameKk: 'Қате' }, { nameRu: 'Ошибка\n', nameKk: 'Қате' }, { nameRu: 'Ошибка', nameKk: 'Қате', extra: true }]) expect(() => createMistake(db, value)).toThrow('VALIDATION_ERROR');
    expect(() => updateMistake(db, { ...revision(first), id: 'missing', nameRu: 'Другое', nameKk: 'Басқа' })).toThrow('MISTAKE_NOT_FOUND');
    expect(listMistakes(db)).toHaveLength(7); expect(() => listMistakes(db, {})).toThrow('VALIDATION_ERROR');
  });
  it('retains retired historical tags and forbids new assignments, including after removing an old tag', () => {
    const { db, owner } = fixture(), first = trade(db, owner.id), second = trade(db, owner.id, { status: 'open', closedAt: null });
    const initial = getTradeRecord(db, first);
    const tagged = tagTradeMistakes(db, { ...revision(initial), mistakeIds: ['mistake:fomo', 'mistake:moved_sl'] });
    const fomo = listMistakes(db).find(item => item.id === 'mistake:fomo')!; expect(fomo.usageCount).toBe(1); deleteMistake(db, revision(fomo));
    expect(() => tagTradeMistakes(db, { ...revision(initial), mistakeIds: [] })).toThrow('TRADE_CONFLICT');
    const retained = tagTradeMistakes(db, { ...revision(tagged), mistakeIds: tagged.mistakeIds }); expect(retained.mistakeIds).toEqual(tagged.mistakeIds);
    expect(() => tagTradeMistakes(db, { ...revision(getTradeRecord(db, second)), mistakeIds: ['mistake:fomo'] })).toThrow('MISTAKE_RETIRED');
    expect(() => validateTradeMistakeIds(db, second, ['mistake:fomo'])).toThrow('MISTAKE_RETIRED');
    const removed = tagTradeMistakes(db, { ...revision(retained), mistakeIds: ['mistake:moved_sl'] });
    expect(() => tagTradeMistakes(db, { ...revision(removed), mistakeIds: ['mistake:fomo'] })).toThrow('MISTAKE_RETIRED');
    const open = tagTradeMistakes(db, { ...revision(getTradeRecord(db, second)), mistakeIds: ['mistake:moved_sl'] }); expect(open.mistakeIds).toEqual(['mistake:moved_sl']);
  });
  it('validates all tag IDs before changing any association', () => {
    const { db, owner } = fixture(), id = trade(db, owner.id), original = getTradeRecord(db, id);
    for (const ids of [['mistake:fomo', 'missing'], ['mistake:fomo', 'mistake:fomo'], [''], Array(101).fill('mistake:fomo'), null]) expect(() => tagTradeMistakes(db, { ...revision(original), mistakeIds: ids })).toThrow();
    expect(getTradeRecord(db, id)).toEqual(original);
    const planned = getTradeRecord(db, trade(db, owner.id, { status: 'planned', closedAt: null }));
    expect(() => tagTradeMistakes(db, { ...revision(planned), mistakeIds: [] })).toThrow('INVALID_STATE');
  });
});

describe('archive CSV export', () => {
  it('exports the full filtered result with exact money and spreadsheet-safe escaped user text', () => {
    const { db, owner } = fixture();
    db.prepare('UPDATE accounts SET name=? WHERE id=?').run('  =HYPERLINK("bad")', owner.id);
    const a = trade(db, owner.id, { pnl: -1 }), b = trade(db, owner.id, { pnl: 123 }); trade(db, owner.id, { symbol: 'GBPUSD' });
    db.prepare('UPDATE trades SET note=?,setup=?,emotion_text=?,screenshot_id=? WHERE id=?').run('Line 1, "quote"\r\nLine 2', '\t=CMD()', '@SUM(1)', 'opaque-image-id', a);
    tagTradeMistakes(db, { ...revision(getTradeRecord(db, b)), mistakeIds: ['mistake:fomo'] });
    const result = exportArchiveCsv(db, filtered({ symbol: 'EURUSD' }, { pageSize: 1, page: 2 }));
    expect(result.count).toBe(2); expect(result.csv.startsWith('\uFEFFid,')).toBe(true);
    expect(result.csv).toContain('"\'  =HYPERLINK(""bad"")"'); expect(result.csv).toContain('"\'\t=CMD()"'); expect(result.csv).toContain('"\'@SUM(1)"');
    expect(result.csv).toContain('"Line 1, ""quote""\r\nLine 2"'); expect(result.csv).toContain(',-0.01,'); expect(result.csv).toContain(',1.23,');
    expect(result.csv).toContain('screenshot_id'); expect(result.csv).toContain('"opaque-image-id"');
    expect(result.csv).toContain(a); expect(result.csv).toContain(b); expect(result.csv).not.toContain('GBPUSD');
  });
  it('bounds generated CSV byte size before passing data to the native save dialog', () => {
    const { db, owner } = fixture(), id = trade(db, owner.id);
    db.prepare('UPDATE trades SET note=? WHERE id=?').run('я'.repeat(11 * 1024 * 1024), id);
    expect(() => exportArchiveCsv(db, query())).toThrow('EXPORT_TOO_LARGE');
  });
});
