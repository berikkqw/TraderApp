import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { defaultSessionSettings, emptyArchiveFilters, type ArchiveQuery } from '../shared/archive.js';
import type { Mt5Deal } from '../shared/mt5.js';
import { mapMt5Deals } from '../src/domain/mt5.js';
import { openDatabase } from './db.js';
import { createAccount, getAccount } from './accounts.js';
import { deleteArchiveTrade, exportArchiveCsv, getArchiveTrade, listArchive, tagTradeMistakes, updateArchiveExecution } from './archive.js';
import { syncBrokerTrades } from './broker-trades.js';
import { getStrategy } from './strategies.js';
import { setSessionSettings } from './session-settings.js';
import { deleteMistake, listMistakes } from './mistakes.js';
import { getTradeRecord, reviewTrade } from './trade-plans.js';

const now = Date.parse('2026-10-13T10:00:00.000Z');
const strategyId = 'strategy:template:smc';
let db: Database.Database;
let accountId: string;
function query(changes: Partial<ArchiveQuery> = {}): ArchiveQuery {
  return { filters: { ...emptyArchiveFilters }, sortBy: 'date', sortDirection: 'asc', page: 1, pageSize: 10, trendPeriod: 'week', ...changes };
}
function insert(id: string, pnl: number, extra: { openedAt?: string; closedAt?: string; session?: string; account?: string } = {}) {
  const openedAt = extra.openedAt ?? '2026-10-12T10:00:00.000Z', closedAt = extra.closedAt ?? '2026-10-12T11:00:00.000Z';
  db.prepare(`INSERT INTO trades(id,account_id,strategy_id,symbol,side,status,volume,entry_price,exit_price,pnl_minor,opened_at,closed_at,created_at,updated_at,session)
    VALUES (?,?,?,'EURUSD','buy','closed',1,1.1,1.102,?,?,?,?,?,?)`)
    .run(id, extra.account ?? accountId, strategyId, pnl, openedAt, closedAt, openedAt, closedAt, extra.session ?? null);
}
function deal(ticket: string, changes: Partial<Mt5Deal> = {}): Mt5Deal {
  return { ticket, order: ticket, position_id: '100', time: (now - 10000) / 1000, time_msc: now - 10000,
    type: 0, entry: 0, volume: 1, price: 1.1, commission: 0, swap: 0, profit: 0, fee: 0, symbol: 'EURUSD', comment: '', ...changes };
}
function review(id: string, mistakeIds: string[]) {
  const trade = getTradeRecord(db, id);
  return reviewTrade(db, { id, expectedUpdatedAt: trade.updatedAt, strategyId: trade.strategyId, checkedRuleIds: [], setup: '', screenshotId: null,
    mistakeIds, emotionRating: null, emotionText: '', notes: '' });
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now); db = openDatabase(':memory:');
  accountId = createAccount(db, { name: 'Archive account', broker: '', type: 'demo', currency: 'USD', startingBalanceMinor: 100000 }).account.id;
});
afterEach(() => { db.close(); vi.useRealTimers(); });

describe('archive cross-module invariants', () => {
  it('hides broker executions without changing realized balance/equity or resurrecting on replay', () => {
    db.prepare("UPDATE accounts SET source='mt5' WHERE id=?").run(accountId);
    const deals = [deal('101'), deal('102', { type: 1, entry: 1, price: 1.102, profit: 50, time_msc: now - 2000 })];
    const exits = mapMt5Deals(deals).trades;
    db.transaction(() => syncBrokerTrades(db, accountId, [], exits, deals))();
    const archived = listArchive(db, query()).trades[0]!;
    const before = getAccount(db, { id: accountId });
    expect(before.account.currentBalanceMinor).toBe(105000);
    deleteArchiveTrade(db, { id: archived.id, expectedUpdatedAt: archived.updatedAt });
    expect(listArchive(db, query()).total).toBe(0);
    db.transaction(() => syncBrokerTrades(db, accountId, [], exits, deals))();
    expect(listArchive(db, query()).total).toBe(0);
    expect(exportArchiveCsv(db, query()).count).toBe(0);
    const after = getAccount(db, { id: accountId });
    expect(after.account.currentBalanceMinor).toBe(before.account.currentBalanceMinor);
    expect(after.equity).toEqual(before.equity);
    expect(db.prepare('SELECT count(*) AS n FROM broker_realizations').get()).toEqual({ n: 1 });
    expect(db.prepare('SELECT count(*) AS n FROM trades').get()).toEqual({ n: 1 });
  });

  it('keeps manually hidden trades in account balance but excludes them from archive/strategy statistics', () => {
    insert('manual', -2500);
    const archived = getArchiveTrade(db, { id: 'manual' });
    expect(getStrategy(db, { id: strategyId }).stats.tradeCount).toBe(1);
    deleteArchiveTrade(db, { id: archived.id, expectedUpdatedAt: archived.updatedAt });
    expect(getAccount(db, { id: accountId }).account.currentBalanceMinor).toBe(97500);
    expect(getStrategy(db, { id: strategyId }).stats.tradeCount).toBe(0);
    expect(listArchive(db, query()).performance.tradeCount).toBe(0);
    expect(() => getArchiveTrade(db, { id: 'manual' })).toThrow('TRADE_NOT_FOUND');
  });

  it('applies session edits consistently to strategy fallback, archive filters, and export while preserving recorded sessions', () => {
    insert('auto-win', 100, { openedAt: '2026-10-12T07:00:00Z', closedAt: '2026-10-12T08:00:00Z' });
    insert('recorded-loss', -100, { session: 'asia', openedAt: '2026-10-12T07:00:00Z', closedAt: '2026-10-12T08:00:00Z' });
    expect(getStrategy(db, { id: strategyId }).stats.bestSession).toEqual({ session: 'asia', winRate: 50, tradeCount: 2 });
    setSessionSettings(db, { ...defaultSessionSettings, utcOffsetMinutes: defaultSessionSettings.utcOffsetMinutes + 120 });
    expect(getStrategy(db, { id: strategyId }).stats.bestSession).toEqual({ session: 'london', winRate: 100, tradeCount: 1 });
    const london = query({ filters: { ...emptyArchiveFilters, session: 'london' } });
    expect(listArchive(db, london).trades.map(row => [row.id, row.sessionSource])).toEqual([['auto-win', 'auto']]);
    expect(exportArchiveCsv(db, london).count).toBe(1);
    expect(exportArchiveCsv(db, london).csv).toContain('"london","auto"');
    expect(getArchiveTrade(db, { id: 'recorded-loss' })).toMatchObject({ session: 'asia', sessionSource: 'recorded' });
    expect(db.prepare('SELECT session FROM trades WHERE id=?').get('auto-win')).toEqual({ session: null });
  });

  it('uses the same fixed-offset date boundaries in archive filters, trends, and full-result export', () => {
    insert('before', -100, { openedAt: '2026-09-30T20:00:00Z', closedAt: '2026-09-30T22:59:59.999Z' });
    insert('at-start', -200, { openedAt: '2026-09-30T20:00:00Z', closedAt: '2026-09-30T23:00:00.000Z' });
    insert('before-end', -300, { openedAt: '2026-10-01T20:00:00Z', closedAt: '2026-10-01T22:59:59.999Z' });
    insert('at-end', -400, { openedAt: '2026-10-01T20:00:00Z', closedAt: '2026-10-01T23:00:00.000Z' });
    setSessionSettings(db, { ...defaultSessionSettings, utcOffsetMinutes: 60 });
    const request = query({ filters: { ...emptyArchiveFilters, dateFrom: '2026-10-01', dateTo: '2026-10-01' }, trendPeriod: 'month', pageSize: 1, page: 2 });
    const result = listArchive(db, request);
    expect(result.total).toBe(2); expect(result.trades.map(row => row.id)).toEqual(['before-end']);
    expect(result.performance.currencies[0]!.totalPnlMinor).toBe(-500);
    expect(result.mistakes.trend).toEqual([{ period: '2026-10-01', tradeCount: 2, taggedTradeCount: 0, tagCount: 0, losses: [] }]);
    expect(exportArchiveCsv(db, request).count).toBe(2);
    expect(exportArchiveCsv(db, request).csv).toContain('"at-start"');
    expect(exportArchiveCsv(db, request).csv).not.toContain('"at-end"');
  });

  it('preserves manual plan risk and prior compliance evidence when correcting realized execution', () => {
    insert('planned', 1000);
    db.prepare(`UPDATE trades SET is_planned=1,plan_entry=1.1,plan_sl=1.099,plan_tp=1.102,plan_lots=1,
      entry_tolerance=0.0001,lot_deviation_percent=5,valid_until='2026-10-12T11:00:00.000Z',initial_risk_minor=10000,
      compliance_flags_json='["SL_MOVED"]' WHERE id='planned'`).run();
    const before = getArchiveTrade(db, { id: 'planned' });
    const request = { id: before.id, expectedUpdatedAt: before.updatedAt, entry: 1.1, stopLoss: null, takeProfit: 1.102, exitPrice: 1.099,
      lots: 1, pnlMinor: -10000, openedAt: before.openedAt, closedAt: before.closedAt, initialRiskMinor: 10000 };
    const edited = updateArchiveExecution(db, request);
    expect(edited.complianceFlags).toEqual(['SL_MOVED', 'SL_REMOVED']);
    expect(edited.planSl).toBe(1.099); expect(edited.initialRiskMinor).toBe(10000);
    expect(getAccount(db, { id: accountId }).account.currentBalanceMinor).toBe(90000);
    expect(listArchive(db, query()).performance.avgR).toBe(-1);
    expect(() => updateArchiveExecution(db, { ...request, expectedUpdatedAt: edited.updatedAt, initialRiskMinor: 5000 })).toThrow('VALIDATION_ERROR');
    expect(() => updateArchiveExecution(db, request)).toThrow('TRADE_CONFLICT');
  });

  it('retains historical retired tags across planning review but forbids newly assigning them', () => {
    insert('old', -100); insert('new', -100);
    const mistake = listMistakes(db)[0]!;
    let old = getTradeRecord(db, 'old');
    tagTradeMistakes(db, { id: old.id, expectedUpdatedAt: old.updatedAt, mistakeIds: [mistake.id] });
    deleteMistake(db, { id: mistake.id, expectedUpdatedAt: mistake.updatedAt });
    expect(review('old', [mistake.id]).mistakeIds).toEqual([mistake.id]);
    expect(() => review('new', [mistake.id])).toThrow('VALIDATION_ERROR');
    const result = listArchive(db, query({ filters: { ...emptyArchiveFilters, mistakeId: mistake.id } }));
    expect(result.total).toBe(1); expect(result.mistakes.frequencies[0]!.tradeCount).toBe(1);
    expect(result.options.mistakes.find(row => row.id === mistake.id)?.retiredAt).not.toBeNull();
    old = review('old', []);
    expect(() => tagTradeMistakes(db, { id: old.id, expectedUpdatedAt: old.updatedAt, mistakeIds: [mistake.id] })).toThrow('MISTAKE_RETIRED');
  });
});
