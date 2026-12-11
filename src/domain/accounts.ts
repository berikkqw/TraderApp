import {
  currencies,
  type Account,
  type AccountSummary,
  type AccountTotals,
  type BalanceBreakdown,
  type CashTransaction,
  type CashTransactionInput,
  type ClosedTradeContribution,
  type EquityPoint,
} from '../../shared/accounts.js';

const maximumSafe = BigInt(Number.MAX_SAFE_INTEGER);

function integer(value: number): bigint {
  if (!Number.isSafeInteger(value)) throw new Error('VALIDATION_ERROR');
  return BigInt(value);
}

function safeNumber(value: bigint): number {
  if (value > maximumSafe || value < -maximumSafe) throw new Error('BALANCE_OVERFLOW');
  return Number(value);
}

function openingBalance(value: number): bigint {
  const amount = integer(value);
  if (amount < 0n) throw new Error('VALIDATION_ERROR');
  return amount;
}

function cashAmount(transaction: Pick<CashTransactionInput, 'type' | 'amountMinor'>): bigint {
  const amount = integer(transaction.amountMinor);
  if (amount <= 0n || (transaction.type !== 'deposit' && transaction.type !== 'withdrawal')) {
    throw new Error('VALIDATION_ERROR');
  }
  return amount;
}

function isClosed(trade: ClosedTradeContribution): boolean {
  if (trade.status !== 'closed' && trade.status !== 'open') throw new Error('VALIDATION_ERROR');
  return trade.status === 'closed';
}

/** All monetary values are integer hundredths of the account currency. */
export function calculateBalance(
  startingBalanceMinor: number,
  transactions: readonly Pick<CashTransactionInput, 'type' | 'amountMinor'>[],
  trades: readonly ClosedTradeContribution[],
): BalanceBreakdown {
  const starting = openingBalance(startingBalanceMinor);
  let deposits = 0n;
  let withdrawals = 0n;
  let closedPnl = 0n;
  for (const transaction of transactions) {
    const amount = cashAmount(transaction);
    if (transaction.type === 'deposit') deposits += amount;
    else withdrawals += amount;
  }
  for (const trade of trades) {
    if (isClosed(trade)) closedPnl += integer(trade.pnlMinor);
  }
  return {
    depositsMinor: safeNumber(deposits),
    withdrawalsMinor: safeNumber(withdrawals),
    closedPnlMinor: safeNumber(closedPnl),
    currentBalanceMinor: safeNumber(starting + deposits - withdrawals + closedPnl),
  };
}

function timestamp(value: string | null): number {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('VALIDATION_ERROR');
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error('VALIDATION_ERROR');
  return parsed;
}

/** A realized balance curve; open positions do not affect the recorded balance. */
export function buildEquityCurve(
  account: Account,
  transactions: readonly CashTransaction[],
  trades: readonly ClosedTradeContribution[],
): EquityPoint[] {
  let balance = openingBalance(account.startingBalanceMinor);
  const events: { id: string; at: number; kind: Exclude<EquityPoint['kind'], 'opening'>; delta: bigint }[] = [];
  for (const transaction of transactions) {
    if (transaction.accountId !== account.id) throw new Error('VALIDATION_ERROR');
    const amount = cashAmount(transaction);
    events.push({
      id: `transaction:${transaction.id}`,
      at: timestamp(transaction.occurredAt),
      kind: transaction.type,
      delta: transaction.type === 'deposit' ? amount : -amount,
    });
  }
  for (const trade of trades) {
    if (isClosed(trade)) {
      events.push({ id: `trade:${trade.id}`, at: timestamp(trade.closedAt), kind: 'trade', delta: integer(trade.pnlMinor) });
    }
  }
  const priority = { deposit: 0, withdrawal: 1, trade: 2 };
  events.sort((a, b) => a.at - b.at || priority[a.kind] - priority[b.kind] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  // Historical funding can predate the date this account was entered in the app.
  const openedAt = Math.min(timestamp(account.createdAt), events[0]?.at ?? Infinity);
  const points: EquityPoint[] = [{
    id: `opening:${account.id}`,
    at: new Date(openedAt).toISOString(),
    kind: 'opening',
    balanceMinor: safeNumber(balance),
  }];
  for (const event of events) {
    balance += event.delta;
    points.push({ id: event.id, at: new Date(event.at).toISOString(), kind: event.kind, balanceMinor: safeNumber(balance) });
  }
  return points;
}

/** No conversion is implied: each account type and currency has its own total. */
export function summarizeAccounts(accounts: readonly AccountSummary[]): AccountTotals[] {
  const groups = new Map<string, {
    type: Account['type']; currency: Account['currency']; count: number;
    starting: bigint; deposits: bigint; withdrawals: bigint; closedPnl: bigint; current: bigint;
  }>();
  for (const account of accounts) {
    if ((account.type !== 'real' && account.type !== 'demo') || !currencies.includes(account.currency)) {
      throw new Error('VALIDATION_ERROR');
    }
    const key = `${account.type}:${account.currency}`;
    const group = groups.get(key) ?? {
      type: account.type, currency: account.currency, count: 0,
      starting: 0n, deposits: 0n, withdrawals: 0n, closedPnl: 0n, current: 0n,
    };
    group.count += 1;
    group.starting += openingBalance(account.startingBalanceMinor);
    const deposits = integer(account.depositsMinor);
    const withdrawals = integer(account.withdrawalsMinor);
    if (deposits < 0n || withdrawals < 0n) throw new Error('VALIDATION_ERROR');
    group.deposits += deposits;
    group.withdrawals += withdrawals;
    group.closedPnl += integer(account.closedPnlMinor);
    group.current += integer(account.currentBalanceMinor);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => (a.type === b.type ? 0 : a.type === 'real' ? -1 : 1) || (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0))
    .map((group) => ({
      type: group.type,
      currency: group.currency,
      count: group.count,
      startingBalanceMinor: safeNumber(group.starting),
      depositsMinor: safeNumber(group.deposits),
      withdrawalsMinor: safeNumber(group.withdrawals),
      closedPnlMinor: safeNumber(group.closedPnl),
      currentBalanceMinor: safeNumber(group.current),
    }));
}

/** Parse decimal input exactly without floating point rounding or truncation. */
export function parseMoneyInput(value: string): number {
  if (typeof value !== 'string') throw new Error('VALIDATION_ERROR');
  const match = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new Error('VALIDATION_ERROR');
  const absolute = BigInt(match[2]!) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
  return safeNumber(match[1] === '-' ? -absolute : absolute);
}

/** Round-trips every safe integer minor-unit amount, including large values. */
export function formatMoneyInput(value: number): string {
  const amount = integer(value);
  const absolute = amount < 0n ? -amount : amount;
  return `${amount < 0n ? '-' : ''}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, '0')}`;
}
