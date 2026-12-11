import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from './db';
import { createAccount, getAccount } from './accounts';
import { saveManualLedger, listManualLedger, deleteManualLedger } from './manual-ledger';
import type { ManualLedgerInput } from '../shared/manualLedger';

const dbs: ReturnType<typeof openDatabase>[] = [];
afterEach(() => { dbs.splice(0).forEach(db => db.close()); });
function fixture() {
  const db = openDatabase(':memory:'); dbs.push(db);
  const account = createAccount(db, { name: 'Manual XM', broker: 'XM', type: 'real', currency: 'USD', startingBalanceMinor: 100000 }).account;
  const input: ManualLedgerInput = { id: 'manual-1', expectedUpdatedAt: null, accountId: account.id, instrumentId: 'instrument:EURUSD',
    side: 'buy', status: 'closed', entry: 1.1, price: 1.102, lots: 1, openedAt: '2026-01-01T10:00:00.000Z', valuedAt: '2026-01-01T11:00:00.000Z', notes: 'Test',
    method: 'contract', contractSize: 100000, tickSize: 1, tickValue: 1, profitCurrency: 'USD', conversionRate: 1,
    commissionMinor: 700, feesMinor: 50, swapMinor: -125, grossOverrideMinor: null };
  return { db, account, input };
}
describe('manual ledger persistence', () => {
  it('round-trips strategy, stop and pip size without inventing a pre-trade plan', () => {
    const { db, input } = fixture();
    const row = saveManualLedger(db, { ...input, strategyId: 'strategy:template:ict', stopLoss: 1.09, pipSize: 0.0001 });
    expect(row.input).toMatchObject({ strategyId: 'strategy:template:ict', stopLoss: 1.09, pipSize: 0.0001 });
    expect(row.trade.isPlanned).toBe(false);
    expect(db.prepare('SELECT initial_risk_minor AS risk FROM trades WHERE id=?').get(input.id)).toEqual({ risk: 100875 });
  });
  it('rejects invalid strategy and wrong-side stops without saving', () => {
    const { db, input } = fixture();
    for (const patch of [{ strategyId: 'missing' }, { stopLoss: 1.2 }, { pipSize: 0 }]) expect(() => saveManualLedger(db, { ...input, ...patch })).toThrow();
    expect(listManualLedger(db, { accountId: input.accountId }).rows).toHaveLength(0);
  });
  it('stores net P&L once and includes it in the account balance and curve', () => {
    const { db, account, input } = fixture(); const result = saveManualLedger(db, input);
    expect(result.netMinor).toBe(19125); expect(result.trade.isPlanned).toBe(false);
    expect(result.trade.complianceFlags).toContain('UNPLANNED_TRADE');
    const details = getAccount(db, { id: account.id });
    expect(details.account.currentBalanceMinor).toBe(119125);
    expect(details.equity.at(-1)?.balanceMinor).toBe(119125);
    expect(() => saveManualLedger(db, input)).toThrow('TRADE_CONFLICT');
    expect(getAccount(db, { id: account.id }).account.currentBalanceMinor).toBe(119125);
  });
  it('keeps open valuation outside balance, moves it into balance on closing, then deletes cleanly', () => {
    const { db, account, input } = fixture(); const open = saveManualLedger(db, { ...input, status: 'open' });
    expect(getAccount(db, { id: account.id }).account.currentBalanceMinor).toBe(100000);
    expect(listManualLedger(db, { accountId: account.id })).toMatchObject({ floatingMinor: 19125, equityMinor: 119125, netMinor: 0 });
    const closed = saveManualLedger(db, { ...open.input, status: 'closed' });
    expect(listManualLedger(db, { accountId: account.id })).toMatchObject({ floatingMinor: 0, equityMinor: 119125, netMinor: 19125 });
    deleteManualLedger(db, { id: closed.trade.id, expectedUpdatedAt: closed.trade.updatedAt });
    expect(getAccount(db, { id: account.id }).account.currentBalanceMinor).toBe(100000);
  });
  it('editing costs replaces the old result and rejects stale revisions', () => {
    const { db, account, input } = fixture(); const first = saveManualLedger(db, input);
    const edited = saveManualLedger(db, { ...first.input, commissionMinor: 1000 });
    expect(edited.netMinor).toBe(18825);
    expect(getAccount(db, { id: account.id }).account.currentBalanceMinor).toBe(118825);
    expect(() => saveManualLedger(db, first.input)).toThrow('TRADE_CONFLICT');
  });
  it('reconciles archive/manual-close overrides without showing stale cost totals', () => {
    const { db, account, input } = fixture(); saveManualLedger(db, input);
    db.prepare('UPDATE trades SET pnl_minor=10000,exit_price=1.103 WHERE id=?').run(input.id);
    const row = listManualLedger(db, { accountId: account.id }).rows[0];
    expect(row.input.grossOverrideMinor).toBe(10875); expect(row.netMinor).toBe(10000); expect(row.input.price).toBe(1.103);
  });
  it('rejects broker accounts, cross-account edits, and malformed costs/timestamps', () => {
    const { db, account, input } = fixture();
    for (const patch of [{ commissionMinor: -1 }, { valuedAt: '2025-01-01T00:00:00.000Z' }, { valuedAt: '2099-01-01T00:00:00.000Z' }, { pnlMinor: 1 }]) {
      expect(() => saveManualLedger(db, { ...input, ...patch })).toThrow('VALIDATION_ERROR');
    }
    saveManualLedger(db, input);
    const other = createAccount(db, { name: 'Other', broker: '', type: 'real', currency: 'USD', startingBalanceMinor: 0 }).account;
    expect(() => saveManualLedger(db, { ...input, accountId: other.id })).toThrow('BROKER_READ_ONLY');
    db.prepare("UPDATE accounts SET source='mt5' WHERE id=?").run(account.id);
    expect(() => saveManualLedger(db, { ...input, id: 'new' })).toThrow('BROKER_READ_ONLY');
    expect(() => deleteManualLedger(db, { id: input.id, expectedUpdatedAt: '' })).toThrow();
  });
});
