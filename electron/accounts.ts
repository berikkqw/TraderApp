import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { currencies, type Account, type AccountDetails, type AccountInput, type AccountSummary, type AccountsSnapshot, type CashTransaction, type CashTransactionInput, type ClosedTradeContribution } from '../shared/accounts.js';
import { buildEquityCurve, calculateBalance, summarizeAccounts } from '../src/domain/accounts.js';

const maxAmountMinor = 1_000_000_000_000;
const accountFields = ['name', 'broker', 'currency', 'type', 'startingBalanceMinor'];
const transactionFields = ['accountId', 'type', 'amountMinor', 'occurredAt', 'note'];
let decodeIdentity: (ciphertext: string) => string | null = () => null;
export function setAccountIdentityDecoder(decoder: typeof decodeIdentity): void { decodeIdentity = decoder; }

function payload(request: unknown, fields: readonly string[]): Record<string, unknown> {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('VALIDATION_ERROR');
  const result = request as Record<string, unknown>;
  if (Object.keys(result).length !== fields.length || fields.some((field) => !Object.hasOwn(result, field))) {
    throw new Error('VALIDATION_ERROR');
  }
  return result;
}

function text(value: unknown, maximum: number, required = true): string {
  if (typeof value !== 'string' || value.length > maximum || value.includes('\0')) throw new Error('VALIDATION_ERROR');
  const trimmed = value.trim();
  if (required && trimmed.length === 0) throw new Error('VALIDATION_ERROR');
  return trimmed;
}

function amount(value: unknown, minimum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > maxAmountMinor) {
    throw new Error('VALIDATION_ERROR');
  }
  return value;
}

function accountInput(row: Record<string, unknown>): AccountInput {
  if (row.type !== 'real' && row.type !== 'demo') throw new Error('VALIDATION_ERROR');
  if (typeof row.currency !== 'string' || !(currencies as readonly string[]).includes(row.currency)) throw new Error('VALIDATION_ERROR');
  return {
    name: text(row.name, 100), broker: text(row.broker, 100, false),
    type: row.type, currency: row.currency as AccountInput['currency'],
    startingBalanceMinor: amount(row.startingBalanceMinor, 0),
  };
}

/** Accept ISO timestamps with a timezone, reject rolled-over dates and future records. */
function occurredAt(value: unknown): string {
  if (typeof value !== 'string') throw new Error('VALIDATION_ERROR');
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) throw new Error('VALIDATION_ERROR');
  const [, year, month, day, hour, minute, second] = match;
  const daysInMonth = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  const timestamp = Date.parse(value);
  if (Number(year) < 1900 || Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > daysInMonth
      || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59
      || !Number.isFinite(timestamp) || timestamp > Date.now() + 60_000) throw new Error('VALIDATION_ERROR');
  return new Date(timestamp).toISOString();
}

function transactionInput(row: Record<string, unknown>): CashTransactionInput {
  if (row.type !== 'deposit' && row.type !== 'withdrawal') throw new Error('VALIDATION_ERROR');
  return {
    accountId: text(row.accountId, 100), type: row.type,
    amountMinor: amount(row.amountMinor, 1), occurredAt: occurredAt(row.occurredAt),
    note: text(row.note, 1000, false),
  };
}

const accountColumns = `id, name, broker, type, currency, source,
  broker_login AS brokerLogin, broker_server AS brokerServer,
  last_synced_at AS lastSyncedAt, sync_status AS syncStatus, sync_error AS syncError,
  sync_interval_minutes AS syncIntervalMinutes, broker_balance_minor AS brokerBalanceMinor,
  broker_equity_minor AS brokerEquityMinor,
  sync_warnings_json AS syncWarnings,
  EXISTS(SELECT 1 FROM broker_credentials WHERE account_id = accounts.id) AS hasCredentials,
  starting_balance_minor AS startingBalanceMinor, created_at AS createdAt, updated_at AS updatedAt`;
const transactionColumns = `id, account_id AS accountId, type, amount_minor AS amountMinor,
  occurred_at AS occurredAt, note, source, external_ticket AS externalTicket, created_at AS createdAt, updated_at AS updatedAt`;

function publicAccount(db: Database.Database, row: Account): Account {
  // Account readers also serve migration tooling on pre-020 databases.
  const isProp = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='prop_accounts'").get()
    && db.prepare('SELECT 1 FROM prop_accounts WHERE account_id=?').get(row.id));
  return { ...row, isProp, hasCredentials: Boolean(row.hasCredentials), syncWarnings: JSON.parse(row.syncWarnings as unknown as string),
    brokerLogin: row.brokerLogin ? decodeIdentity(row.brokerLogin) : null,
    brokerServer: row.brokerServer ? decodeIdentity(row.brokerServer) : null };
}

function readAccount(db: Database.Database, id: string): Account {
  const account = db.prepare(`SELECT ${accountColumns} FROM accounts WHERE id = ?`).get(id) as Account | undefined;
  if (!account) throw new Error('ACCOUNT_NOT_FOUND');
  return publicAccount(db, account);
}

function readHistory(db: Database.Database, accountId: string) {
  const transactions = db.prepare(`SELECT ${transactionColumns} FROM transactions WHERE account_id = ? ORDER BY occurred_at DESC, id`).all(accountId) as CashTransaction[];
  const trades = db.prepare(`SELECT t.id, t.status, t.pnl_minor AS pnlMinor, t.closed_at AS closedAt
    FROM trades t WHERE t.account_id = ? AND t.status IN ('open','closed')
      AND NOT EXISTS(SELECT 1 FROM broker_realizations r WHERE r.trade_id=t.id)
    UNION ALL SELECT 'deal:' || r.external_ticket, 'closed', r.pnl_minor, r.closed_at
      FROM broker_realizations r WHERE r.account_id = ?`).all(accountId, accountId) as ClosedTradeContribution[];
  return { transactions, trades };
}

function readDetails(db: Database.Database, id: string): AccountDetails {
  const account = readAccount(db, id);
  const { transactions, trades } = readHistory(db, id);
  return {
    account: { ...account, ...calculateBalance(account.startingBalanceMinor, transactions, trades) },
    transactions,
    equity: buildEquityCurve(account, transactions, trades),
    hasHistory: transactions.length > 0 || trades.length > 0 || Boolean(db.prepare(`SELECT 1 FROM trades WHERE account_id=?
      UNION ALL SELECT 1 FROM daily_plans WHERE account_id=? AND max_loss_minor IS NOT NULL LIMIT 1`).get(id,id)),
    positions: JSON.parse((db.prepare('SELECT broker_positions_json AS positions FROM accounts WHERE id = ?').get(id) as { positions: string }).positions),
    needsReviewCount: (db.prepare('SELECT count(*) AS count FROM trades WHERE account_id = ? AND needs_review = 1').get(id) as { count: number }).count,
  };
}

export function listAccounts(db: Database.Database): AccountsSnapshot {
  return db.transaction(() => {
    const rows = db.prepare(`SELECT ${accountColumns} FROM accounts ORDER BY created_at, id`).all() as Account[];
    const accounts: AccountSummary[] = rows.map(row => publicAccount(db,row)).map((account) => {
      const { transactions, trades } = readHistory(db, account.id);
      return { ...account, ...calculateBalance(account.startingBalanceMinor, transactions, trades) };
    });
    return { accounts, totals: summarizeAccounts(accounts) };
  })();
}

export function getAccount(db: Database.Database, request: unknown): AccountDetails {
  const id = text(payload(request, ['id']).id, 100);
  return db.transaction(() => readDetails(db, id))();
}

export function createAccount(db: Database.Database, request: unknown): AccountDetails {
  const input = accountInput(payload(request, accountFields));
  return db.transaction(() => {
    const id = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO accounts (id, name, broker, type, currency, starting_balance_minor, created_at, updated_at)
      VALUES (@id, @name, @broker, @type, @currency, @startingBalanceMinor, @now, @now)`).run({ id, ...input, now });
    return readDetails(db, id);
  })();
}

export function updateAccount(db: Database.Database, request: unknown): AccountDetails {
  const row = payload(request, [...accountFields, 'id']);
  const id = text(row.id, 100);
  const input = accountInput(row);
  return db.transaction(() => {
    const existing = readAccount(db, id);
    if (existing.syncStatus === 'syncing') throw new Error('BROKER_BUSY');
    if (existing.source === 'mt5' && (existing.broker !== input.broker || existing.currency !== input.currency || existing.type !== input.type || existing.startingBalanceMinor !== input.startingBalanceMinor)) throw new Error('BROKER_ACCOUNT_LOCKED');
    if (existing.currency !== input.currency) {
      const history = db.prepare(`SELECT 1 FROM transactions WHERE account_id = ? UNION ALL SELECT 1 FROM trades WHERE account_id = ?
        UNION ALL SELECT 1 FROM daily_plans WHERE account_id = ? AND max_loss_minor IS NOT NULL LIMIT 1`).get(id, id, id);
      if (history) throw new Error('CURRENCY_HAS_HISTORY');
    }
    db.prepare(`UPDATE accounts SET name = @name, broker = @broker, type = @type, currency = @currency,
      starting_balance_minor = @startingBalanceMinor, updated_at = @now WHERE id = @id`).run({ id, ...input, now: new Date().toISOString() });
    return readDetails(db, id);
  })();
}

export function deleteAccount(db: Database.Database, request: unknown): { id: string } {
  const id = text(payload(request, ['id']).id, 100);
  return db.transaction(() => {
    if (readAccount(db, id).syncStatus === 'syncing') throw new Error('BROKER_BUSY');
    const result = db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
    if (result.changes !== 1) throw new Error('ACCOUNT_NOT_FOUND');
    return { id };
  })();
}

export function createTransaction(db: Database.Database, request: unknown): AccountDetails {
  const input = transactionInput(payload(request, transactionFields));
  return db.transaction(() => {
    if (readAccount(db, input.accountId).source === 'mt5') throw new Error('BROKER_ACCOUNT_LOCKED');
    db.prepare(`INSERT INTO transactions (id, account_id, type, amount_minor, occurred_at, note, created_at, updated_at)
      VALUES (@id, @accountId, @type, @amountMinor, @occurredAt, @note, @now, @now)`).run({ ...input, id: randomUUID(), now: new Date().toISOString() });
    return readDetails(db, input.accountId);
  })();
}

export function updateTransaction(db: Database.Database, request: unknown): AccountDetails {
  const row = payload(request, [...transactionFields, 'id']);
  const id = text(row.id, 100);
  const input = transactionInput(row);
  return db.transaction(() => {
    if (readAccount(db, input.accountId).source === 'mt5') throw new Error('BROKER_ACCOUNT_LOCKED');
    const result = db.prepare(`UPDATE transactions SET type = @type, amount_minor = @amountMinor,
      occurred_at = @occurredAt, note = @note, updated_at = @now WHERE id = @id AND account_id = @accountId AND source = 'manual'`).run({ ...input, id, now: new Date().toISOString() });
    if (result.changes !== 1) throw new Error('TRANSACTION_NOT_FOUND');
    return readDetails(db, input.accountId);
  })();
}

export function deleteTransaction(db: Database.Database, request: unknown): AccountDetails {
  const row = payload(request, ['id', 'accountId']);
  const id = text(row.id, 100);
  const accountId = text(row.accountId, 100);
  return db.transaction(() => {
    if (readAccount(db, accountId).source === 'mt5') throw new Error('BROKER_ACCOUNT_LOCKED');
    const result = db.prepare("DELETE FROM transactions WHERE id = ? AND account_id = ? AND source = 'manual'").run(id, accountId);
    if (result.changes !== 1) throw new Error('TRANSACTION_NOT_FOUND');
    return readDetails(db, accountId);
  })();
}
