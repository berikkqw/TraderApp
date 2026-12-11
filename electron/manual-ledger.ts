import type Database from 'better-sqlite3';
import type { ManualLedgerInput, ManualLedgerRow, ManualLedgerSnapshot } from '../shared/manualLedger.js';
import { calculateManualResult } from '../src/domain/manualLedger.js';
import { getAccount } from './accounts.js';
import { listInstruments } from './instruments.js';
import { getTradeRecord } from './trade-plans.js';
import type { ArchivedSignal } from '../shared/signalArchive.js';

const keys = ['id','expectedUpdatedAt','accountId','instrumentId','side','status','entry','price','lots','openedAt','valuedAt','notes',
  'method','contractSize','tickSize','tickValue','profitCurrency','conversionRate','commissionMinor','feesMinor','swapMinor','grossOverrideMinor'];
function object(value: unknown, allowed: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION_ERROR');
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== allowed.length || allowed.some(key => !Object.hasOwn(row, key))) throw new Error('VALIDATION_ERROR');
  return row;
}
function string(value: unknown, max = 100): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) throw new Error('VALIDATION_ERROR');
  return value;
}
function timestamp(value: unknown): string {
  const raw = string(value);
  if (!Number.isFinite(Date.parse(raw)) || new Date(raw).toISOString() !== raw || Date.parse(raw) > Date.now()) throw new Error('VALIDATION_ERROR');
  return raw;
}
function manualAccount(db: Database.Database, id: string) {
  const account = getAccount(db, { id }).account;
  if (account.source !== 'manual') throw new Error('BROKER_READ_ONLY');
  return account;
}
function ledgerRow(db: Database.Database, id: string): ManualLedgerRow {
  const trade = getTradeRecord(db, id);
  const stored = db.prepare('SELECT manual_ledger_json FROM trades WHERE id=?').get(id) as { manual_ledger_json: string };
  const input = JSON.parse(stored.manual_ledger_json) as ManualLedgerInput;
  const netMinor = trade.status === 'closed' ? trade.pnlMinor : trade.floatingPnlMinor ?? 0;
  const grossMinor = netMinor + input.commissionMinor + input.feesMinor - input.swapMinor;
  // Archive/manual-close edits remain authoritative; never display a stale calculation.
  const price = trade.exitPrice ?? input.price;
  if (trade.entry !== input.entry || trade.lots !== input.lots || trade.side !== input.side || price !== input.price
    || calculateManualResult({ ...input, accountCurrency: trade.currency }).netMinor !== netMinor) input.grossOverrideMinor = grossMinor;
  const linked = db.prepare('SELECT snapshot_json FROM trade_signals WHERE trade_id=?').get(id) as {snapshot_json:string}|undefined;
  return { trade, grossMinor, netMinor, signal: linked ? JSON.parse(linked.snapshot_json) : null, input: { ...input, expectedUpdatedAt: trade.updatedAt, entry: trade.entry, price,
    lots: trade.lots, side: trade.side, status: trade.status === 'closed' ? 'closed' : 'open', openedAt: trade.openedAt,
    valuedAt: trade.closedAt ?? input.valuedAt, notes: trade.notes, strategyId: trade.strategyId, stopLoss: trade.stopLoss, takeProfit: trade.takeProfit } };
}
export function listManualLedger(db: Database.Database, request: unknown): ManualLedgerSnapshot {
  const row = object(request, ['accountId']); const account = manualAccount(db, string(row.accountId));
  const ids = db.prepare("SELECT id FROM trades WHERE account_id=? AND source='manual' AND manual_ledger_json IS NOT NULL AND status IN ('open','closed') ORDER BY opened_at DESC,id").all(account.id) as { id: string }[];
  const rows = ids.map(item => ledgerRow(db, item.id));
  const closed = rows.filter(item => item.trade.status === 'closed');
  const sum = (values: number[]) => { const total = values.reduce((acc, value) => acc + BigInt(value), 0n); if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < -BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('VALIDATION_ERROR'); return Number(total); };
  const floating = db.prepare("SELECT floating_pnl_minor FROM trades WHERE account_id=? AND status='open'").all(account.id) as { floating_pnl_minor: number | null }[];
  const floatingMinor = sum(floating.map(item => item.floating_pnl_minor ?? 0));
  return { rows, grossMinor: sum(closed.map(item => item.grossMinor)), commissionMinor: sum(closed.map(item => item.input.commissionMinor)),
    feesMinor: sum(closed.map(item => item.input.feesMinor)), swapMinor: sum(closed.map(item => item.input.swapMinor)),
    netMinor: sum(closed.map(item => item.netMinor)), floatingMinor, equityMinor: sum([account.currentBalanceMinor, floatingMinor]),
    unvaluedOpenCount: floating.filter(item => item.floating_pnl_minor === null).length };
}
export function saveManualLedger(db: Database.Database, request: unknown): ManualLedgerRow {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('VALIDATION_ERROR');
  const optional = ['strategyId','stopLoss','takeProfit','pipSize','signalId'].filter(key => Object.hasOwn(request, key));
  const row = object(request, [...keys,...optional]);
  if (row.strategyId !== undefined && row.strategyId !== null) string(row.strategyId);
  if (row.signalId !== undefined && row.signalId !== null) string(row.signalId,300);
  for (const key of ['stopLoss','takeProfit','pipSize']) if (row[key] !== undefined && !((key==='stopLoss' || key==='takeProfit') && row[key]===null) && (typeof row[key] !== 'number' || !Number.isFinite(row[key]) || Number(row[key])<=0)) throw new Error('VALIDATION_ERROR');
  string(row.id); string(row.accountId); string(row.instrumentId);
  timestamp(row.openedAt); timestamp(row.valuedAt);
  if (!['open','closed'].includes(String(row.status)) || Date.parse(String(row.valuedAt)) < Date.parse(String(row.openedAt))
    || typeof row.notes !== 'string' || row.notes.length > 10000 || row.notes.includes('\0')) throw new Error('VALIDATION_ERROR');
  if (row.expectedUpdatedAt !== null) string(row.expectedUpdatedAt);
  const input = { ...row } as unknown as ManualLedgerInput;
  return db.transaction(() => {
    const account = manualAccount(db, input.accountId);
    const instrument = listInstruments(db).find(item => item.id === input.instrumentId);
    if (!instrument) throw new Error('INSTRUMENT_NOT_FOUND');
    let signal: ArchivedSignal | null = null;
    if (input.signalId) {
      const archived = db.prepare("SELECT * FROM signal_archive WHERE id=? AND stage='entry'").get(input.signalId) as {id:string;provider:ArchivedSignal['provider'];symbol:string;timeframe:ArchivedSignal['timeframe'];confirmation:ArchivedSignal['confirmation'];event_json:string;recorded_at:string}|undefined;
      if (!archived) throw new Error('VALIDATION_ERROR');
      signal = {id:archived.id,provider:archived.provider,symbol:archived.symbol,timeframe:archived.timeframe,confirmation:archived.confirmation,event:JSON.parse(archived.event_json),recordedAt:archived.recorded_at};
      if (signal.symbol.replaceAll('/','').toUpperCase() !== instrument.symbol.replaceAll('/','').toUpperCase() || signal.event.zone?.direction !== input.side || signal.event.time * 1000 > Date.parse(input.openedAt)) throw new Error('VALIDATION_ERROR');
      if (input.strategyId && input.strategyId !== signal.event.strategyId) throw new Error('VALIDATION_ERROR');
      if (db.prepare('SELECT id FROM strategies WHERE id=?').get(signal.event.strategyId)) input.strategyId = signal.event.strategyId;
    }
    if (input.strategyId && !db.prepare('SELECT id FROM strategies WHERE id=?').get(input.strategyId)) throw new Error('STRATEGY_NOT_FOUND');
    if (input.stopLoss != null && (input.side === 'buy' ? input.stopLoss >= input.entry : input.stopLoss <= input.entry)) throw new Error('VALIDATION_ERROR');
    if (input.takeProfit != null && (input.side === 'buy' ? input.takeProfit <= input.entry : input.takeProfit >= input.entry)) throw new Error('VALIDATION_ERROR');
    const result = calculateManualResult({ ...input, accountCurrency: account.currency });
    const existing = db.prepare('SELECT id,manual_ledger_json FROM trades WHERE id=?').get(input.id) as { id: string; manual_ledger_json: string | null } | undefined;
    let at = new Date().toISOString();
    if (existing) {
      const trade = getTradeRecord(db, input.id);
      if (trade.accountId !== input.accountId || trade.source !== 'manual' || !existing.manual_ledger_json || trade.isPlanned) throw new Error('BROKER_READ_ONLY');
      if (input.expectedUpdatedAt !== trade.updatedAt) throw new Error('TRADE_CONFLICT');
      at = new Date(Math.max(Date.now(), Date.parse(trade.updatedAt) + 1)).toISOString();
    } else if (input.expectedUpdatedAt !== null) throw new Error('TRADE_NOT_FOUND');
    const values = { id: input.id, account: account.id, instrument: instrument.id, symbol: instrument.symbol, side: input.side,
      status: input.status, lots: input.lots, entry: input.entry, exit: input.status === 'closed' ? input.price : null,
      pnl: input.status === 'closed' ? result.netMinor : 0, floating: input.status === 'open' ? result.netMinor : null,
      opened: input.openedAt, closed: input.status === 'closed' ? input.valuedAt : null, notes: input.notes, at, json: JSON.stringify(input) };
    if (!existing) db.prepare(`INSERT INTO trades(id,account_id,instrument_id,symbol,side,status,volume,entry_price,exit_price,pnl_minor,
      floating_pnl_minor,opened_at,closed_at,note,created_at,updated_at,source,is_planned,needs_review,compliance_flags_json,manual_ledger_json)
      VALUES (@id,@account,@instrument,@symbol,@side,@status,@lots,@entry,@exit,@pnl,@floating,@opened,@closed,@notes,@at,@at,'manual',0,1,'["UNPLANNED_TRADE"]',@json)`).run(values);
    else db.prepare(`UPDATE trades SET instrument_id=@instrument,symbol=@symbol,side=@side,status=@status,volume=@lots,entry_price=@entry,
      exit_price=@exit,pnl_minor=@pnl,floating_pnl_minor=@floating,opened_at=@opened,closed_at=@closed,note=@notes,updated_at=@at,manual_ledger_json=@json WHERE id=@id`).run(values);
    if (input.strategyId !== undefined) db.prepare('UPDATE trades SET strategy_id=?,needs_review=? WHERE id=?').run(input.strategyId, input.strategyId ? 0 : 1, input.id);
    if (input.stopLoss !== undefined) db.prepare('UPDATE trades SET stop_loss=? WHERE id=?').run(input.stopLoss, input.id);
    if (input.takeProfit !== undefined) db.prepare('UPDATE trades SET take_profit=? WHERE id=?').run(input.takeProfit, input.id);
    if (input.stopLoss != null) {
      const risk = Math.max(0,-calculateManualResult({...input,price:input.stopLoss,grossOverrideMinor:null,accountCurrency:account.currency}).netMinor);
      if (risk > 0 && risk <= 1_000_000_000_000) db.prepare('UPDATE trades SET initial_risk_minor=COALESCE(initial_risk_minor,?) WHERE id=?').run(risk,input.id);
    }
    if (input.signalId !== undefined) {
      db.prepare('DELETE FROM trade_signals WHERE trade_id=?').run(input.id);
      if (signal) db.prepare('INSERT INTO trade_signals(trade_id,signal_id,snapshot_json) VALUES (?,?,?)').run(input.id,signal.id,JSON.stringify(signal));
    }
    // Validate the resulting account total while the write can still roll back.
    getAccount(db, { id: account.id });
    return ledgerRow(db, input.id);
  })();
}
export function deleteManualLedger(db: Database.Database, request: unknown): { id: string } {
  const row = object(request, ['id','expectedUpdatedAt']); const id = string(row.id); string(row.expectedUpdatedAt);
  return db.transaction(() => {
    const trade = getTradeRecord(db, id); manualAccount(db, trade.accountId);
    const stored = db.prepare('SELECT manual_ledger_json FROM trades WHERE id=?').get(id) as { manual_ledger_json: string | null };
    if (trade.source !== 'manual' || !stored.manual_ledger_json || trade.isPlanned) throw new Error('BROKER_READ_ONLY');
    if (row.expectedUpdatedAt !== trade.updatedAt) throw new Error('TRADE_CONFLICT');
    db.prepare('DELETE FROM trades WHERE id=?').run(id);
    return { id };
  })();
}
