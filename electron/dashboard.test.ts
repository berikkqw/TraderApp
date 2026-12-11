import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDashboardSnapshot } from './dashboard.js';
import { openDatabase } from './db.js';
import { createAccount } from './accounts.js';
import { registerDashboardIpc } from './ipc/dashboard.js';

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (event: IpcMainInvokeEvent, request?: unknown) => unknown>() }));
vi.mock('electron', () => ({ ipcMain: { handle: (channel: string, callback: (event: IpcMainInvokeEvent, request?: unknown) => unknown) => handlers.set(channel, callback) } }));
let db: Database.Database;
const now = new Date('2026-10-13T12:00:00.000Z');
beforeEach(() => { db = openDatabase(':memory:'); handlers.clear(); });
afterEach(() => { if (db.open) db.close(); });
const account = (currency = 'USD') => createAccount(db, { name: currency, broker: '', currency, type: 'real', startingBalanceMinor: 100000 }).account;
function trade(accountId: string, id: string, pnl = 10000, status = 'closed') {
  const at = '2026-10-13T10:00:00.000Z';
  db.prepare(`INSERT INTO trades(id,account_id,symbol,side,volume,entry_price,status,pnl_minor,opened_at,closed_at,created_at,updated_at)
    VALUES (?,?,'EURUSD','buy',1,1.1,?,?,?,?,?,?)`).run(id, accountId, status, pnl, at, status === 'closed' ? at : null, at, at);
}
describe('dashboard read-only snapshot', () => {
  it('returns a safe empty snapshot on a new database', () => {
    expect(getDashboardSnapshot(db, { accountId: null, range: '30d' }, now)).toMatchObject({ accountCount: 0, tradeCount: 0, currencies: [], recent: [], today: [] });
  });
  it('applies account and range filters and never mixes currencies', () => {
    const a = account(), b = account('EUR'); trade(a.id, 'a'); trade(b.id, 'b', -7000);
    expect(getDashboardSnapshot(db, { accountId: a.id, range: 'today' }, now)).toMatchObject({ accountCount: 1, tradeCount: 1, currencies: [{ currency: 'USD', totalPnlMinor: 10000 }] });
    expect(getDashboardSnapshot(db, { accountId: null, range: 'all' }, now).currencies).toHaveLength(2);
  });
  it('does not mutate/expire plans or expose archived executions in performance', () => {
    const a = account(); trade(a.id, 'planned', 0, 'planned'); trade(a.id, 'deleted');
    db.prepare('UPDATE trades SET valid_until=? WHERE id=?').run('2020-01-01T00:00:00.000Z', 'planned');
    db.prepare('UPDATE trades SET archive_deleted_at=? WHERE id=?').run(now.toISOString(), 'deleted');
    const before = db.prepare('SELECT * FROM trades ORDER BY id').all();
    const snapshot = getDashboardSnapshot(db, { accountId: a.id, range: 'today' }, now);
    expect(snapshot.tradeCount).toBe(0); expect(snapshot.recent.map(row => row.id)).toEqual(['planned']);
    expect(db.prepare('SELECT * FROM trades ORDER BY id').all()).toEqual(before);
  });
  it('daily safety totals count broker partial realizations exactly once and preserve archived ledger results', () => {
    const a = account(); trade(a.id, 'closed', 10000); trade(a.id, 'open', 0, 'open'); trade(a.id, 'deleted', -1000);
    db.prepare('UPDATE trades SET archive_deleted_at=? WHERE id=?').run(now.toISOString(), 'deleted');
    const insert = db.prepare('INSERT INTO broker_realizations(account_id,external_ticket,trade_id,pnl_minor,closed_at) VALUES (?,?,?,?,?)');
    insert.run(a.id, 'ticket1', 'closed', 10000, '2026-10-13T10:00:00.000Z');
    insert.run(a.id, 'ticket2', 'open', -2000, '2026-10-13T10:00:00.000Z');
    const snapshot = getDashboardSnapshot(db, { accountId: a.id, range: 'today' }, now);
    expect(snapshot.today[0]).toMatchObject({ realizedPnlMinor: 7000, tradesToday: 3 });
    expect(snapshot.currencies[0].totalPnlMinor).toBe(10000);
  });
  it.each([null, {}, [], { range: 'bad', accountId: null }, { range: 'today', accountId: ' ' }, { range: 'today', accountId: null, extra: true }, { range: 'today', accountId: 1 }])('rejects malformed request %j', input => {
    expect(() => getDashboardSnapshot(db, input, now)).toThrow('VALIDATION_ERROR');
  });
  it('validates account existence', () => expect(() => getDashboardSnapshot(db, { accountId: 'missing', range: 'all' }, now)).toThrow('ACCOUNT_NOT_FOUND'));
  it('localizes only the mistake definitions used by visible loss charts', () => {
    const a = account(); trade(a.id, 'tagged', -1200);
    const mistake = db.prepare('SELECT id,name_ru AS ru,name_kk AS kk FROM mistakes ORDER BY id LIMIT 1').get() as { id: string; ru: string; kk: string };
    db.prepare('INSERT INTO trade_mistakes(trade_id,mistake_id,created_at) VALUES (?,?,?)').run('tagged', mistake.id, now.toISOString());
    const input = { accountId: a.id, range: 'all' };
    expect(getDashboardSnapshot(db, input, now).mistakes).toEqual([{ id: mistake.id, name: mistake.ru }]);
    db.prepare("UPDATE settings SET value='kk' WHERE key='language'").run();
    expect(getDashboardSnapshot(db, input, now).mistakes).toEqual([{ id: mistake.id, name: mistake.kk }]);
    expect(getDashboardSnapshot(db, input, now).currencies[0].mistakes).toEqual([{ id: mistake.id, lossMinor: 1200, tradeCount: 1 }]);
  });
  it('checks sender trust and sanitizes unexpected repository errors', () => {
    registerDashboardIpc(db, () => false);
    expect(() => handlers.get('dashboard:snapshot')!({} as IpcMainInvokeEvent, { accountId: null, range: 'all' })).toThrow('Untrusted IPC sender');
    registerDashboardIpc(db, () => true);
    expect(handlers.get('dashboard:snapshot')!({} as IpcMainInvokeEvent, null)).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    db.close();
    expect(handlers.get('dashboard:snapshot')!({} as IpcMainInvokeEvent, { accountId: null, range: 'all' })).toEqual({ ok: false, error: 'DASHBOARD_FAILED' });
  });
});
