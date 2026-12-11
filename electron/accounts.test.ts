import type Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from './db.js';
import { createAccount, createTransaction, deleteAccount, deleteTransaction, getAccount, listAccounts, updateAccount, updateTransaction } from './accounts.js';
import type { AccountInput } from '../shared/accounts.js';

const connections: Database.Database[] = [];
const input: AccountInput = { name: 'Primary', broker: 'XM', currency: 'USD', type: 'real', startingBalanceMinor: 100_000 };
const date = '2024-01-01T10:00:00.000Z';
function connect() {
  const db = openDatabase(':memory:');
  connections.push(db);
  return db;
}
function addTrade(db: Database.Database, accountId: string, id: string, pnl: number, status = 'closed') {
  db.prepare(`INSERT INTO trades (id, account_id, symbol, side, volume, entry_price, status, pnl_minor, opened_at, closed_at, created_at, updated_at)
    VALUES (?, ?, 'EURUSD', 'buy', 1, 1.1, ?, ?, ?, ?, ?, ?)`).run(id, accountId, status, pnl, date, status === 'closed' ? date : null, date, date);
}
function cash(accountId: string) {
  return { accountId, type: 'deposit' as const, amountMinor: 20_000, occurredAt: date, note: '' };
}
afterEach(() => {
  for (const db of connections.splice(0)) db.close();
});

describe('accounts repository', () => {
  it('creates, reads, edits and deletes an account with its computed opening balance', () => {
    const db = connect();
    expect(listAccounts(db)).toEqual({ accounts: [], totals: [] });
    const created = createAccount(db, { ...input, name: '  Primary  ' });
    expect(created.account).toMatchObject({ ...input, currentBalanceMinor: 100_000 });
    expect(created.transactions).toEqual([]);
    expect(created.equity).toHaveLength(1);
    expect(created.equity[0].balanceMinor).toBe(100_000);
    expect(created.hasHistory).toBe(false);
    expect(getAccount(db, { id: created.account.id })).toEqual(created);
    const edited = updateAccount(db, { ...input, id: created.account.id, name: 'Practice', type: 'demo', currency: 'EUR', startingBalanceMinor: 5_000 });
    expect(edited.account).toMatchObject({ name: 'Practice', type: 'demo', currency: 'EUR', currentBalanceMinor: 5_000 });
    expect(edited.account.createdAt).toBe(created.account.createdAt);
    expect(deleteAccount(db, { id: created.account.id })).toEqual({ id: created.account.id });
    expect(() => getAccount(db, { id: created.account.id })).toThrow('ACCOUNT_NOT_FOUND');
    expect(listAccounts(db)).toEqual({ accounts: [], totals: [] });
  });

  it('balances cash flows and only closed trade net P&L; totals keep account types and currencies separate', () => {
    const db = connect();
    const real = createAccount(db, input).account;
    const demo = createAccount(db, { ...input, type: 'demo' }).account;
    createAccount(db, { ...input, currency: 'EUR', startingBalanceMinor: 70_000 });
    createTransaction(db, cash(real.id));
    createTransaction(db, { ...cash(real.id), type: 'withdrawal', amountMinor: 5_000 });
    addTrade(db, real.id, 'win', 10_000);
    addTrade(db, real.id, 'loss', -2_500);
    addTrade(db, real.id, 'unrealized', 50_000, 'open');
    addTrade(db, demo.id, 'demo-loss', -1_000);
    const details = getAccount(db, { id: real.id });
    expect(details.account).toMatchObject({ depositsMinor: 20_000, withdrawalsMinor: 5_000, closedPnlMinor: 7_500, currentBalanceMinor: 122_500 });
    expect(details.hasHistory).toBe(true);
    expect(details.equity.at(-1)?.balanceMinor).toBe(122_500);
    expect(details.equity).toHaveLength(5);
    expect(listAccounts(db).totals).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'real', currency: 'USD', count: 1, currentBalanceMinor: 122_500 }),
      expect.objectContaining({ type: 'real', currency: 'EUR', count: 1, currentBalanceMinor: 70_000 }),
      expect.objectContaining({ type: 'demo', currency: 'USD', count: 1, currentBalanceMinor: 99_000 }),
    ]));
  });

  it('edits and deletes cash records and prevents access through the wrong account', () => {
    const db = connect();
    const first = createAccount(db, input).account;
    const second = createAccount(db, { ...input, name: 'Other' }).account;
    const record = createTransaction(db, cash(first.id)).transactions[0];
    expect(() => updateTransaction(db, { ...cash(second.id), id: record.id })).toThrow('TRANSACTION_NOT_FOUND');
    expect(() => deleteTransaction(db, { accountId: second.id, id: record.id })).toThrow('TRANSACTION_NOT_FOUND');
    expect(getAccount(db, { id: first.id }).account.currentBalanceMinor).toBe(120_000);
    const updated = updateTransaction(db, { ...cash(first.id), id: record.id, type: 'withdrawal', amountMinor: 200_000, note: 'Correction', occurredAt: '2023-12-31T23:00:00+05:00' });
    expect(updated.account.currentBalanceMinor).toBe(-100_000);
    expect(updated.transactions[0]).toMatchObject({ note: 'Correction', occurredAt: '2023-12-31T18:00:00.000Z' });
    expect(updated.transactions[0].createdAt).toBe(record.createdAt);
    expect(updated.equity[0].at).toBe('2023-12-31T18:00:00.000Z');
    const removed = deleteTransaction(db, { accountId: first.id, id: record.id });
    expect(removed.account.currentBalanceMinor).toBe(100_000);
    expect(removed.hasHistory).toBe(false);
    expect(removed.transactions).toEqual([]);
  });

  it.each(['cash', 'open trade'])('blocks currency changes with %s history and rolls back other changes', (history) => {
    const db = connect();
    const account = createAccount(db, input).account;
    if (history === 'cash') createTransaction(db, cash(account.id));
    else addTrade(db, account.id, 'trade', 0, 'open');
    expect(() => updateAccount(db, { ...input, id: account.id, name: 'Changed', currency: 'EUR' })).toThrow('CURRENCY_HAS_HISTORY');
    expect(getAccount(db, { id: account.id }).account).toMatchObject({ name: input.name, currency: 'USD' });
    expect(updateAccount(db, { ...input, id: account.id, name: 'Renamed' }).account.name).toBe('Renamed');
  });

  it.each([
    null, [], {}, { ...input, unexpected: true }, { ...input, name: '' }, { ...input, name: 'x'.repeat(101) },
    { ...input, broker: 'x'.repeat(101) }, { ...input, type: 'live' }, { ...input, currency: 'XYZ' },
    { ...input, startingBalanceMinor: -1 }, { ...input, startingBalanceMinor: 0.5 },
    { ...input, startingBalanceMinor: 1_000_000_000_001 }, { ...input, startingBalanceMinor: NaN },
  ])('rejects malformed account payload %j without writing', (request) => {
    const db = connect();
    expect(() => createAccount(db, request)).toThrow('VALIDATION_ERROR');
    expect(listAccounts(db).accounts).toEqual([]);
  });

  it.each([
    { amountMinor: 0 }, { amountMinor: -1 }, { amountMinor: 1.25 }, { amountMinor: 1_000_000_000_001 },
    { occurredAt: '2024-02-30T10:00:00.000Z' }, { occurredAt: '2024-01-01' },
    { occurredAt: '2999-01-01T00:00:00.000Z' }, { type: 'transfer' }, { note: 'x'.repeat(1001) }, { unexpected: true },
  ])('rejects malformed cash payload %j without writing', (override) => {
    const db = connect();
    const account = createAccount(db, input).account;
    expect(() => createTransaction(db, { ...cash(account.id), ...override })).toThrow('VALIDATION_ERROR');
    expect(getAccount(db, { id: account.id }).transactions).toEqual([]);
  });

  it('rejects missing entities and SQL-like ids without harming the database', () => {
    const db = connect();
    const id = "missing'; DROP TABLE accounts; --";
    expect(() => getAccount(db, { id })).toThrow('ACCOUNT_NOT_FOUND');
    expect(() => updateAccount(db, { ...input, id })).toThrow('ACCOUNT_NOT_FOUND');
    expect(() => deleteAccount(db, { id })).toThrow('ACCOUNT_NOT_FOUND');
    expect(() => createTransaction(db, cash(id))).toThrow('ACCOUNT_NOT_FOUND');
    expect(listAccounts(db).accounts).toEqual([]);
  });

  it('cascades account-owned records while preserving independent strategies and mistake definitions', () => {
    const db = connect();
    const account = createAccount(db, input).account;
    createTransaction(db, cash(account.id));
    db.prepare(`INSERT INTO strategies (id,name,created_at,updated_at) VALUES ('strategy','Breakout',?,?)`).run(date, date);
    db.prepare(`INSERT INTO strategy_rules (id,strategy_id,text,created_at,updated_at) VALUES ('rule','strategy','Wait for close',?,?)`).run(date, date);
    addTrade(db, account.id, 'trade', 0);
    db.prepare(`UPDATE trades SET strategy_id = 'strategy' WHERE id = 'trade'`).run();
    db.prepare(`INSERT INTO trade_rule_checks (id,trade_id,strategy_rule_id,rule_text,created_at,updated_at) VALUES ('check','trade','rule','Wait for close',?,?)`).run(date, date);
    db.prepare(`INSERT INTO mistakes (id,code,name_ru,name_kk,created_at,updated_at) VALUES ('test-mistake','test','Test','Test',?,?)`).run(date, date);
    db.prepare(`INSERT INTO trade_mistakes (trade_id,mistake_id,created_at) VALUES ('trade','test-mistake',?)`).run(date);
    db.prepare(`INSERT INTO journal_entries (id,account_id,trade_id,entry_date,created_at,updated_at) VALUES ('journal',?,'trade','2024-01-01',?,?)`).run(account.id, date, date);
    db.prepare(`INSERT INTO daily_plans (id,account_id,plan_date,created_at,updated_at) VALUES ('plan',?,'2024-01-01',?,?)`).run(account.id, date, date);
    db.prepare(`INSERT INTO drawings (id,account_id,trade_id,symbol,timeframe,kind,data_json,created_at,updated_at) VALUES ('drawing',?,'trade','EURUSD','H1','line','{}',?,?)`).run(account.id, date, date);
    deleteAccount(db, { id: account.id });
    for (const table of ['accounts','transactions','trades','trade_rule_checks','trade_mistakes','journal_entries','daily_plans','drawings']) {
      expect(db.prepare(`SELECT count(*) AS count FROM ${table}`).get()).toEqual({ count: 0 });
    }
    expect(db.prepare(`SELECT count(*) AS count FROM strategies WHERE is_template = 0`).get()).toEqual({ count: 1 });
    expect(db.prepare(`SELECT id FROM mistakes WHERE id = 'test-mistake'`).get()).toEqual({ id: 'test-mistake' });
  });

  it('preserves historical checklist wording when a strategy or rule is removed', () => {
    const db = connect();
    const account = createAccount(db, input).account;
    addTrade(db, account.id, 'trade', 500);
    db.prepare(`INSERT INTO strategies (id,name,created_at,updated_at) VALUES ('strategy','Breakout',?,?)`).run(date, date);
    db.prepare(`INSERT INTO strategy_rules (id,strategy_id,text,created_at,updated_at) VALUES ('rule','strategy','Wait',?,?)`).run(date, date);
    db.prepare(`UPDATE trades SET strategy_id = 'strategy' WHERE id = 'trade'`).run();
    db.prepare(`INSERT INTO trade_rule_checks (id,trade_id,strategy_rule_id,rule_text,is_checked,created_at,updated_at) VALUES ('check','trade','rule','Wait',1,?,?)`).run(date, date);
    db.prepare(`DELETE FROM strategies WHERE id = 'strategy'`).run();
    expect(db.prepare(`SELECT strategy_id FROM trades WHERE id = 'trade'`).get()).toEqual({ strategy_id: null });
    expect(db.prepare(`SELECT strategy_rule_id, rule_text, is_checked FROM trade_rule_checks`).get()).toEqual({ strategy_rule_id: null, rule_text: 'Wait', is_checked: 1 });
    expect(getAccount(db, { id: account.id }).account.currentBalanceMinor).toBe(100_500);
  });

  it('rejects cross-account trade attachments and invalid SQLite ledger amounts', () => {
    const db = connect();
    const first = createAccount(db, input).account;
    const second = createAccount(db, input).account;
    addTrade(db, first.id, 'trade', 0);
    const insert = db.prepare(`INSERT INTO journal_entries (id,account_id,trade_id,entry_date,created_at,updated_at) VALUES ('journal',?,'trade','2024-01-01',?,?)`);
    expect(() => insert.run(second.id, date, date)).toThrow('Trade/account mismatch');
    insert.run(first.id, date, date);
    expect(() => db.prepare(`UPDATE trades SET account_id = ? WHERE id = 'trade'`).run(second.id)).toThrow('Trade/account mismatch');
    expect(() => db.prepare(`UPDATE accounts SET starting_balance_minor = 0.5 WHERE id = ?`).run(first.id)).toThrow('CHECK constraint failed');
    expect(() => db.prepare(`UPDATE trades SET pnl_minor = 0.5 WHERE id = 'trade'`).run()).toThrow('CHECK constraint failed');
    db.prepare(`DELETE FROM trades WHERE id = 'trade'`).run();
    expect(db.prepare(`SELECT account_id, trade_id FROM journal_entries WHERE id = 'journal'`).get()).toEqual({ account_id: first.id, trade_id: null });
  });
});
