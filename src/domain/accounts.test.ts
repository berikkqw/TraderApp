import { describe, expect, it } from 'vitest';
import type { Account, AccountSummary, CashTransaction, ClosedTradeContribution } from '../../shared/accounts';
import { buildEquityCurve, calculateBalance, formatMoneyInput, parseMoneyInput, summarizeAccounts } from './accounts';

const account: Account = {
  id: 'account-1', name: 'Main', broker: 'Broker', currency: 'USD', type: 'real',
  startingBalanceMinor: 100_000, createdAt: '2026-02-03T00:00:00.000Z', updatedAt: '2026-02-03T00:00:00.000Z',
  source: 'manual', brokerLogin: null, brokerServer: null, lastSyncedAt: null, syncStatus: 'idle', syncError: null,
  syncIntervalMinutes: 0, brokerBalanceMinor: null, brokerEquityMinor: null, hasCredentials: false, syncWarnings: [],
};
function cash(id: string, type: CashTransaction['type'], amountMinor: number, occurredAt = '2026-02-04T12:00:00.000Z'): CashTransaction {
  return { id, type, amountMinor, occurredAt, accountId: account.id, note: '', createdAt: account.createdAt, updatedAt: account.updatedAt, source: 'manual', externalTicket: null };
}
function trade(id: string, pnlMinor: number, status: ClosedTradeContribution['status'] = 'closed', closedAt: string | null = '2026-02-05T12:00:00.000Z'): ClosedTradeContribution {
  return { id, pnlMinor, status, closedAt };
}
function summary(overrides: Partial<AccountSummary> = {}): AccountSummary {
  return { ...account, ...calculateBalance(account.startingBalanceMinor, [], []), ...overrides };
}

describe('calculateBalance', () => {
  it('combines funding and signed realized P&L, ignoring open trades', () => {
    expect(calculateBalance(100_000, [cash('d', 'deposit', 20_000), cash('w', 'withdrawal', 5_000)], [
      trade('win', 12_345), trade('loss', -2_000), trade('open', 50_000, 'open', null),
    ])).toEqual({ depositsMinor: 20_000, withdrawalsMinor: 5_000, closedPnlMinor: 10_345, currentBalanceMinor: 125_345 });
  });

  it('preserves exact cents across repeated operations and allows a negative balance', () => {
    const deposits = Array.from({ length: 10 }, (_, index) => cash(String(index), 'deposit', 10));
    expect(calculateBalance(0, deposits, [trade('loss', -101)]).currentBalanceMinor).toBe(-1);
  });

  it('accumulates with full precision even if intermediate trade sums exceed safe numbers', () => {
    expect(calculateBalance(0, [], [trade('a', Number.MAX_SAFE_INTEGER), trade('b', 1), trade('c', -1)]).closedPnlMinor)
      .toBe(Number.MAX_SAFE_INTEGER);
  });

  it('rejects overflow in balances and individual totals', () => {
    expect(() => calculateBalance(Number.MAX_SAFE_INTEGER, [cash('d', 'deposit', 1)], [])).toThrow('BALANCE_OVERFLOW');
    expect(() => calculateBalance(0, [cash('d', 'deposit', Number.MAX_SAFE_INTEGER), cash('d2', 'deposit', 1), cash('w', 'withdrawal', 1)], []))
      .toThrow('BALANCE_OVERFLOW');
  });

  it.each([NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects invalid integer amounts %s', (amount) => {
    expect(() => calculateBalance(amount, [], [])).toThrow('VALIDATION_ERROR');
    expect(() => calculateBalance(0, [cash('d', 'deposit', amount)], [])).toThrow('VALIDATION_ERROR');
    expect(() => calculateBalance(0, [], [trade('t', amount)])).toThrow('VALIDATION_ERROR');
  });

  it('rejects negative openings, nonpositive cash amounts, and unknown kinds or statuses', () => {
    expect(() => calculateBalance(-1, [], [])).toThrow('VALIDATION_ERROR');
    for (const amount of [-1, 0]) expect(() => calculateBalance(0, [cash('d', 'deposit', amount)], [])).toThrow('VALIDATION_ERROR');
    expect(() => calculateBalance(0, [cash('d', 'invalid' as 'deposit', 1)], [])).toThrow('VALIDATION_ERROR');
    expect(() => calculateBalance(0, [], [trade('t', 1, 'invalid' as 'open')])).toThrow('VALIDATION_ERROR');
  });
});

describe('buildEquityCurve', () => {
  it('keeps the opening point first for backdated funding and deterministically orders ties', () => {
    const at = '2026-01-01T10:00:00.000Z';
    const transactions = [cash('z', 'withdrawal', 1_000, at), cash('b', 'deposit', 200, at), cash('a', 'deposit', 100, at)];
    const trades = [trade('z', -50, 'closed', at), trade('a', 10, 'closed', at), trade('open', 500, 'open', null)];
    const curve = buildEquityCurve(account, transactions, trades);
    expect(curve.map((point) => point.id)).toEqual(['opening:account-1', 'transaction:a', 'transaction:b', 'transaction:z', 'trade:a', 'trade:z']);
    expect(curve[0]?.at).toBe(at);
    expect(curve.map((point) => point.balanceMinor)).toEqual([100_000, 100_100, 100_300, 99_300, 99_310, 99_260]);
    expect(curve.at(-1)?.balanceMinor).toBe(calculateBalance(account.startingBalanceMinor, transactions, trades).currentBalanceMinor);
    expect(buildEquityCurve(account, [...transactions].reverse(), [...trades].reverse())).toEqual(curve);
  });

  it('sorts actual instants across timezone offsets and preserves the input arrays', () => {
    const transactions = [cash('later', 'withdrawal', 1, '2026-02-05T01:00:00Z'), cash('earlier', 'deposit', 2, '2026-02-05T03:00:00+05:00')];
    const curve = buildEquityCurve(account, transactions, []);
    expect(curve.map((point) => point.id)).toEqual(['opening:account-1', 'transaction:earlier', 'transaction:later']);
    expect(transactions[0]?.id).toBe('later');
    expect(curve[1]?.at).toBe('2026-02-04T22:00:00.000Z');
  });

  it('includes an opening point when history is empty', () => {
    expect(buildEquityCurve(account, [], [])).toEqual([{ id: 'opening:account-1', at: account.createdAt, kind: 'opening', balanceMinor: 100_000 }]);
  });

  it('rejects invalid event dates, a missing closure date, and cash from another account', () => {
    expect(() => buildEquityCurve(account, [cash('d', 'deposit', 1, 'invalid')], [])).toThrow('VALIDATION_ERROR');
    expect(() => buildEquityCurve(account, [], [trade('t', 1, 'closed', null)])).toThrow('VALIDATION_ERROR');
    expect(() => buildEquityCurve(account, [{ ...cash('d', 'deposit', 1), accountId: 'other' }], [])).toThrow('VALIDATION_ERROR');
  });
});

describe('summarizeAccounts', () => {
  it('keeps Real/Demo and each currency separate', () => {
    const totals = summarizeAccounts([
      summary({ id: 'a', type: 'real', currency: 'USD' }),
      summary({ id: 'b', type: 'demo', currency: 'USD' }),
      summary({ id: 'c', type: 'real', currency: 'EUR' }),
      summary({ id: 'd', type: 'real', currency: 'USD', startingBalanceMinor: 200, depositsMinor: 300, withdrawalsMinor: 50, closedPnlMinor: -100, currentBalanceMinor: 350 }),
    ]);
    expect(totals.map(({ type, currency, count, currentBalanceMinor }) => ({ type, currency, count, currentBalanceMinor }))).toEqual([
      { type: 'real', currency: 'EUR', count: 1, currentBalanceMinor: 100_000 },
      { type: 'real', currency: 'USD', count: 2, currentBalanceMinor: 100_350 },
      { type: 'demo', currency: 'USD', count: 1, currentBalanceMinor: 100_000 },
    ]);
    expect(totals[1]).toMatchObject({ startingBalanceMinor: 100_200, depositsMinor: 300, withdrawalsMinor: 50, closedPnlMinor: -100 });
    expect(summarizeAccounts([])).toEqual([]);
  });

  it('rejects an unsafe aggregate', () => {
    expect(() => summarizeAccounts([summary({ startingBalanceMinor: Number.MAX_SAFE_INTEGER }), summary()])).toThrow('BALANCE_OVERFLOW');
  });
});

describe('money input', () => {
  it.each([
    ['0', 0], ['1', 100], ['1.1', 110], ['1.01', 101], ['0.29', 29], ['-0.01', -1], ['+12.34', 1234], [' 12.34 ', 1234],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER], ['-90071992547409.91', Number.MIN_SAFE_INTEGER],
  ])('parses %s exactly', (input, expected) => expect(parseMoneyInput(input)).toBe(expected));

  it.each(['', ' ', '1e2', '1.001', '1,20', '1.', '.25', '--1', 'NaN', 'Infinity', '1 000', '+'])('rejects malformed input %j', (input) => {
    expect(() => parseMoneyInput(input)).toThrow('VALIDATION_ERROR');
  });

  it('rejects decimals beyond the safe integer range', () => {
    expect(() => parseMoneyInput('90071992547409.92')).toThrow('BALANCE_OVERFLOW');
    expect(() => parseMoneyInput('-90071992547409.92')).toThrow('BALANCE_OVERFLOW');
  });

  it.each([0, 1, -1, 10, 29, 1234, -1234, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER])('round-trips minor amount %s', (amount) => {
    expect(parseMoneyInput(formatMoneyInput(amount))).toBe(amount);
    expect(formatMoneyInput(amount)).toMatch(/^-?\d+\.\d{2}$/);
  });
});
