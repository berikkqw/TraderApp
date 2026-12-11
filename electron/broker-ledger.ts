import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import type { ImportedTrade, Mt5Deal } from '../shared/mt5.js';
import { moneyToMinor } from '../src/domain/mt5.js';

const maxMinor = 1_000_000_000_000;
export function brokerMoney(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('VALIDATION_ERROR');
  const rounded = moneyToMinor(value);
  if (!Number.isSafeInteger(rounded) || Math.abs(rounded) > maxMinor) throw new Error('VALIDATION_ERROR');
  return rounded === 0 ? 0 : rounded;
}
type StoredTicket = { external_ticket: string; external_position_id: string | null; ticket_kind: ImportedTrade['ticketKind']; volume: number; pnl_minor: number; closed_at: string; symbol: string; side: string; entry_price: number; exit_price: number; opened_at: string };

export function filterImportedTrades(db: Database.Database, accountId: string, trades: readonly ImportedTrade[]) {
  const stored = db.prepare(`SELECT external_ticket, external_position_id, ticket_kind, volume, pnl_minor, closed_at, symbol, side, entry_price, exit_price, opened_at
    FROM trades t WHERE account_id = ? AND external_ticket IS NOT NULL AND t.status='closed'
    AND NOT EXISTS(SELECT 1 FROM broker_realizations r WHERE r.trade_id=t.id)`).all(accountId) as StoredTicket[];
  const realizations = db.prepare('SELECT payload_json FROM broker_realizations WHERE account_id=?').all(accountId) as { payload_json: string }[];
  for (const row of realizations) {
    const trade = JSON.parse(row.payload_json) as ImportedTrade;
    stored.push({ external_ticket: trade.externalTicket, external_position_id: trade.externalPositionId, ticket_kind: trade.ticketKind,
      volume: trade.volume, pnl_minor: trade.pnlMinor, closed_at: trade.closedAt, symbol: trade.symbol, side: trade.side, entry_price: trade.entryPrice, exit_price: trade.exitPrice, opened_at: trade.openedAt });
  }
  const unidentifiedSymbols = new Set(stored.filter(row => row.ticket_kind === 'deal' && !row.external_position_id).map(row => row.symbol));
  const aggregateSymbols = new Set(stored.filter(row => row.ticket_kind === 'position').map(row => row.symbol));
  if (trades.some(row => (row.ticketKind === 'position' && unidentifiedSymbols.has(row.symbol))
    || (row.ticketKind === 'deal' && !row.externalPositionId && aggregateSymbols.has(row.symbol)))) throw new Error('IMPORT_TICKET_CONFLICT');
  const tickets = new Map(stored.map(row => [row.external_ticket, row]));
  const positions = new Map<string, Set<string>>();
  const storedByPosition = new Map<string, StoredTicket[]>();
  const incomingByPosition = new Map<string, ImportedTrade[]>();
  for (const row of stored) if (row.external_position_id) {
    const kinds = positions.get(row.external_position_id) ?? new Set();
    kinds.add(row.ticket_kind); positions.set(row.external_position_id, kinds);
    const rows = storedByPosition.get(row.external_position_id) ?? [];
    rows.push(row); storedByPosition.set(row.external_position_id, rows);
  }
  for (const row of trades) if (row.externalPositionId) {
    const rows = incomingByPosition.get(row.externalPositionId) ?? [];
    rows.push(row); incomingByPosition.set(row.externalPositionId, rows);
  }
  const fresh: ImportedTrade[] = [];
  let duplicates = 0;
  const matchedPositions = new Set<string>();
  for (const positionId of positions.keys()) {
    const previous = storedByPosition.get(positionId)!;
    const incoming = incomingByPosition.get(positionId) ?? [];
    const oldAggregate = previous.some(row => row.ticket_kind === 'position');
    const newAggregate = incoming.some(row => row.ticketKind === 'position');
    if (!incoming.length || oldAggregate === newAggregate) continue;
    // A partial deal export is not equivalent to a complete position aggregate.
    const sumVolume = (rows: { volume: number }[]) => rows.reduce((sum, row) => sum + row.volume, 0);
    const oldPnl = previous.reduce((sum, row) => sum + BigInt(row.pnl_minor), 0n);
    const newPnl = incoming.reduce((sum, row) => sum + BigInt(row.pnlMinor), 0n);
    const oldClose = previous.reduce((latest, row) => Math.max(latest, Math.floor(Date.parse(row.closed_at) / 1000)), 0);
    const newClose = incoming.reduce((latest, row) => Math.max(latest, Math.floor(Date.parse(row.closedAt) / 1000)), 0);
    if (Math.abs(sumVolume(previous) - sumVolume(incoming)) > 1e-8 || oldPnl !== newPnl || oldClose !== newClose) throw new Error('IMPORT_TICKET_CONFLICT');
    matchedPositions.add(positionId);
  }
  for (const trade of trades) {
    if (trade.externalPositionId && matchedPositions.has(trade.externalPositionId)) { duplicates++; continue; }
    const same = tickets.get(trade.externalTicket);
    if (same && same.ticket_kind !== trade.ticketKind) throw new Error('IMPORT_TICKET_CONFLICT');
    if (same && (same.symbol !== trade.symbol || same.side !== trade.side
      || (same.external_position_id && trade.externalPositionId && same.external_position_id !== trade.externalPositionId)
      || Math.abs(same.entry_price-trade.entryPrice)>1e-8 || Math.abs(same.exit_price-trade.exitPrice)>1e-8
      || Math.floor(Date.parse(same.opened_at)/1000)!==Math.floor(Date.parse(trade.openedAt)/1000)
      || Math.abs(same.volume - trade.volume) > 1e-8 || same.pnl_minor !== trade.pnlMinor
      || Math.floor(Date.parse(same.closed_at) / 1000) !== Math.floor(Date.parse(trade.closedAt) / 1000))) throw new Error('IMPORT_TICKET_CONFLICT');
    const kinds = trade.externalPositionId ? positions.get(trade.externalPositionId) : undefined;
    if (same || (kinds && (trade.ticketKind === 'position' || kinds.has('position')))) { duplicates++; continue; }
    fresh.push(trade);
    tickets.set(trade.externalTicket, { external_ticket: trade.externalTicket, external_position_id: trade.externalPositionId, ticket_kind: trade.ticketKind, volume: trade.volume, pnl_minor: trade.pnlMinor, closed_at: trade.closedAt, symbol: trade.symbol, side: trade.side, entry_price: trade.entryPrice, exit_price: trade.exitPrice, opened_at: trade.openedAt });
    if (trade.externalPositionId) {
      const next = positions.get(trade.externalPositionId) ?? new Set();
      next.add(trade.ticketKind); positions.set(trade.externalPositionId, next);
    }
  }
  return { fresh, duplicates };
}

export function insertImportedTrades(db: Database.Database, accountId: string, trades: readonly ImportedTrade[], source: 'mt5' | 'import') {
  return db.transaction(() => {
  if (source === 'mt5') {
    const backfill = db.prepare("UPDATE trades SET external_position_id=? WHERE account_id=? AND external_ticket=? AND ticket_kind='deal' AND external_position_id IS NULL");
    for (const row of trades) if (row.externalPositionId) backfill.run(row.externalPositionId, accountId, row.externalTicket);
  }
  const { fresh, duplicates } = filterImportedTrades(db, accountId, trades);
  const insert = db.prepare(`INSERT INTO trades
    (id, account_id, symbol, side, status, volume, entry_price, exit_price, pnl_minor, opened_at, closed_at,
     created_at, updated_at, external_ticket, external_position_id, ticket_kind, source, needs_review, review_reason, compliance_flags_json)
    VALUES (@id,@accountId,@symbol,@side,'closed',@volume,@entryPrice,@exitPrice,@pnlMinor,@openedAt,@closedAt,
     @now,@now,@externalTicket,@externalPositionId,@ticketKind,@source,1,@reviewReason,'["UNPLANNED_TRADE"]')`);
  const now = new Date().toISOString();
  for (const trade of fresh) insert.run({ ...trade, id: randomUUID(), accountId, source, now });
  return { added: fresh.length, duplicates };
  })();
}

/** Non-trading balance movements; credit is equity support, not account balance. */
export function importBrokerCash(db: Database.Database, accountId: string, deals: readonly Mt5Deal[]): void {
  const insert = db.prepare(`INSERT INTO transactions
    (id,account_id,type,amount_minor,occurred_at,note,created_at,updated_at,source,external_ticket)
    VALUES (@id,@accountId,@type,@amount,@at,@note,@now,@now,'mt5',@ticket)
    ON CONFLICT(account_id,external_ticket) WHERE external_ticket IS NOT NULL DO NOTHING`);
  for (const deal of deals) {
    if (![2,4,5,6,7,8,9,10,11,12,15,16,17].includes(deal.type)) continue;
    const net = brokerMoney(deal.profit + deal.commission + deal.swap + deal.fee);
    if (!net) continue;
    if (!/^[1-9]\d{0,19}$/.test(deal.ticket)) throw new Error('VALIDATION_ERROR');
    const at = new Date(deal.time_msc || deal.time * 1000).toISOString();
    insert.run({ id: randomUUID(), accountId, type: net > 0 ? 'deposit' : 'withdrawal', amount: Math.abs(net), at,
      note: `MT5 #${deal.ticket} · balance adjustment (${deal.type})`, now: new Date().toISOString(), ticket: deal.ticket });
  }
}
