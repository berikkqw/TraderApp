import type Database from 'better-sqlite3';
import type { AccountCurrency } from '../shared/accounts.js';
import type { AccountSource } from '../shared/mt5.js';
import type { AnalyticsTrade, ArchiveExecutionUpdate, ArchiveFilters, ArchiveQuery, ArchiveSnapshot, ArchiveSort, ArchiveTrade, SessionSettings } from '../shared/archive.js';
import type { TradeRecord, TradeRevision } from '../shared/tradePlans.js';
import { strategyText, type Strategy, type TradeSession } from '../shared/strategies.js';
import { calculateArchivePerformance } from '../src/domain/archivePerformance.js';
import { calculateMistakeStats } from '../src/domain/mistakeStats.js';
import { detectTradeSession, parseTradeTimestamp } from '../src/domain/tradeSessions.js';
import { evaluateTradeCompliance } from '../src/domain/tradeMatcher.js';
import { formatMoneyInput } from '../src/domain/accounts.js';
import { getTradeRecord } from './trade-plans.js';
import { listMistakes, validateTradeMistakeIds } from './mistakes.js';
import { getSettings } from './settings.js';
import { getSessionSettings } from './session-settings.js';
import { archiveCalendar } from '../src/domain/archiveCalendar.js';
export { getSessionSettings, setSessionSettings } from './session-settings.js';

const sortKeys: readonly ArchiveSort[] = ['date', 'account', 'symbol', 'side', 'strategy', 'pnl', 'rMultiple', 'lots', 'session'];
const sessions: readonly TradeSession[] = ['asia', 'london', 'newYork', 'overlap', 'other'];
const filterKeys = ['accountId', 'strategyId', 'symbol', 'session', 'result', 'mistakeId', 'dateFrom', 'dateTo'];
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION_ERROR');
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))) throw new Error('VALIDATION_ERROR');
  return row;
}
function text(value: unknown, maximum = 100): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum || value.trim() !== value || /[\0\r\n]/.test(value)) throw new Error('VALIDATION_ERROR');
  return value;
}
function numeric(value: unknown, minimum: number, maximum: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum || (integer && !Number.isSafeInteger(value))) throw new Error('VALIDATION_ERROR');
  return value;
}
function timestamp(value: unknown): string { return new Date(parseTradeTimestamp(value)).toISOString(); }
function date(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('VALIDATION_ERROR');
  if (timestamp(`${value}T00:00:00.000Z`).slice(0, 10) !== value) throw new Error('VALIDATION_ERROR');
  return value;
}
function revision(row: Record<string, unknown>): TradeRevision {
  const expectedUpdatedAt = timestamp(row.expectedUpdatedAt);
  if (row.expectedUpdatedAt !== expectedUpdatedAt) throw new Error('VALIDATION_ERROR');
  return { id: text(row.id), expectedUpdatedAt };
}
function nextRevision(previous: string): string { return new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString(); }
function parseQuery(value: unknown): ArchiveQuery {
  const keys = ['filters', 'sortBy', 'sortDirection', 'page', 'pageSize', 'trendPeriod'];
  if (value && typeof value === 'object' && Object.hasOwn(value,'calendarMonth')) keys.push('calendarMonth');
  const row = record(value, keys), filters = record(row.filters, filterKeys);
  if (keys.includes('calendarMonth') && (typeof row.calendarMonth !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(row.calendarMonth) || row.calendarMonth<'1900-01' || row.calendarMonth>'9999-12')) throw new Error('VALIDATION_ERROR');
  if (!sortKeys.includes(row.sortBy as ArchiveSort) || !['asc', 'desc'].includes(row.sortDirection as string) || !['week', 'month'].includes(row.trendPeriod as string)) throw new Error('VALIDATION_ERROR');
  const parsed: ArchiveFilters = {
    accountId: filters.accountId === null ? null : text(filters.accountId), strategyId: filters.strategyId === null ? null : text(filters.strategyId),
    symbol: filters.symbol === null ? null : text(filters.symbol), mistakeId: filters.mistakeId === null ? null : text(filters.mistakeId),
    session: filters.session as ArchiveFilters['session'], result: filters.result as ArchiveFilters['result'],
    dateFrom: filters.dateFrom === null ? null : date(filters.dateFrom), dateTo: filters.dateTo === null ? null : date(filters.dateTo),
  };
  if ((parsed.session !== null && !sessions.includes(parsed.session)) || (parsed.result !== null && !['win', 'loss', 'breakeven'].includes(parsed.result))
    || (parsed.dateFrom !== null && parsed.dateTo !== null && parsed.dateFrom > parsed.dateTo)) throw new Error('VALIDATION_ERROR');
  return { ...(keys.includes('calendarMonth')?{calendarMonth:row.calendarMonth as string}:{}), filters: parsed, sortBy: row.sortBy as ArchiveSort, sortDirection: row.sortDirection as 'asc' | 'desc',
    page: numeric(row.page, 1, 1_000_000, true), pageSize: numeric(row.pageSize, 1, 100, true), trendPeriod: row.trendPeriod as 'week' | 'month' };
}
interface ArchiveRow {
  id: string; accountId: string; currency: AccountCurrency; pnlMinor: number; initialRiskMinor: number | null; closedAt: string;
  openedAt: string; accountName: string; accountSource: AccountSource; strategyId: string | null; strategyName: string | null;
  translations: string | null; symbol: string; side: 'buy' | 'sell'; lots: number; storedSession: TradeSession | null;
  source: AccountSource; externalTicket: string | null; externalPositionId: string | null; brokerCycleKey: string | null;
  hasRealizations: number; mistakeIdsJson: string;
}
interface SelectedTrade extends AnalyticsTrade {
  openedAt: string; accountName: string; strategyId: string | null; strategyName: string | null;
  symbol: string; side: 'buy' | 'sell'; lots: number; session: TradeSession; sessionSource: 'auto' | 'recorded';
  rMultiple: number | null; executionEditable: boolean;
}
const select = `SELECT t.id,t.account_id AS accountId,a.currency,t.pnl_minor AS pnlMinor,t.initial_risk_minor AS initialRiskMinor,
  t.closed_at AS closedAt,t.opened_at AS openedAt,a.name AS accountName,a.source AS accountSource,t.strategy_id AS strategyId,
  s.name AS strategyName,s.translations_json AS translations,t.symbol,t.side,t.volume AS lots,t.session AS storedSession,
  t.source,t.external_ticket AS externalTicket,t.external_position_id AS externalPositionId,t.broker_cycle_key AS brokerCycleKey,
  EXISTS(SELECT 1 FROM broker_realizations r WHERE r.trade_id=t.id) AS hasRealizations,
  (SELECT json_group_array(mistake_id) FROM (SELECT mistake_id FROM trade_mistakes WHERE trade_id=t.id ORDER BY mistake_id)) AS mistakeIdsJson
  FROM trades t JOIN accounts a ON a.id=t.account_id LEFT JOIN strategies s ON s.id=t.strategy_id`;
function localizedName(name: string, translations: string | null, language: 'ru' | 'kk' | 'en'): string {
  return strategyText({ name, description: '', translations: translations ? JSON.parse(translations) : null } as Strategy, language).name;
}
function decorate(row: ArchiveRow, settings: SessionSettings, language: 'ru' | 'kk' | 'en'): SelectedTrade {
  return { id: row.id, accountId: row.accountId, currency: row.currency, pnlMinor: row.pnlMinor, initialRiskMinor: row.initialRiskMinor,
    closedAt: row.closedAt, openedAt: row.openedAt, accountName: row.accountName, strategyId: row.strategyId,
    strategyName: row.strategyName === null ? null : localizedName(row.strategyName, row.translations, language), symbol: row.symbol,
    side: row.side, lots: row.lots, session: row.storedSession ?? detectTradeSession(row.openedAt, settings),
    sessionSource: row.storedSession === null ? 'auto' : 'recorded', mistakeIds: JSON.parse(row.mistakeIdsJson),
    rMultiple: row.initialRiskMinor === null ? null : row.pnlMinor / row.initialRiskMinor,
    executionEditable: row.source === 'manual' && row.accountSource !== 'mt5' && row.externalTicket === null && row.externalPositionId === null && row.brokerCycleKey === null && !row.hasRealizations };
}
function selectedTrades(db: Database.Database, query: ArchiveQuery, settings: SessionSettings): SelectedTrade[] {
  const filters = query.filters, clauses = ["t.status='closed'", 't.archive_deleted_at IS NULL'], parameters: (string | number)[] = [];
  if (filters.accountId !== null) { clauses.push('t.account_id=?'); parameters.push(filters.accountId); }
  if (filters.strategyId === '__none__') clauses.push('t.strategy_id IS NULL');
  else if (filters.strategyId !== null) { clauses.push('t.strategy_id=?'); parameters.push(filters.strategyId); }
  if (filters.symbol !== null) { clauses.push('t.symbol=?'); parameters.push(filters.symbol); }
  if (filters.mistakeId !== null) { clauses.push('EXISTS(SELECT 1 FROM trade_mistakes tm WHERE tm.trade_id=t.id AND tm.mistake_id=?)'); parameters.push(filters.mistakeId); }
  if (filters.result !== null) clauses.push(filters.result === 'win' ? 't.pnl_minor>0' : filters.result === 'loss' ? 't.pnl_minor<0' : 't.pnl_minor=0');
  // Julian arithmetic accepts any explicit timestamp offset stored by historical imports.
  if (filters.dateFrom !== null) { clauses.push('julianday(t.closed_at)>=julianday(?)'); parameters.push(new Date(Date.parse(`${filters.dateFrom}T00:00:00.000Z`) - settings.utcOffsetMinutes * 60_000).toISOString()); }
  if (filters.dateTo !== null) { clauses.push('julianday(t.closed_at)<julianday(?)'); parameters.push(new Date(Date.parse(`${filters.dateTo}T00:00:00.000Z`) + 86_400_000 - settings.utcOffsetMinutes * 60_000).toISOString()); }
  const language = getSettings(db).language;
  const rows = (db.prepare(`${select} WHERE ${clauses.join(' AND ')}`).all(...parameters) as ArchiveRow[]).map(row => decorate(row, settings, language))
    .filter(row => filters.session === null || row.session === filters.session);
  const value = (row: SelectedTrade): number | string | null => {
    switch (query.sortBy) {
      case 'date': return Date.parse(row.closedAt); case 'account': return row.accountName; case 'strategy': return row.strategyName;
      case 'pnl': return row.pnlMinor; case 'rMultiple': return row.rMultiple; default: return row[query.sortBy];
    }
  };
  const direction = query.sortDirection === 'asc' ? 1 : -1;
  return rows.sort((a, b) => {
    const av = value(a), bv = value(b);
    if (av === null || bv === null) return av === bv ? a.id.localeCompare(b.id) : av === null ? 1 : -1;
    const comparison = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), language);
    return comparison * direction || a.id.localeCompare(b.id);
  });
}
function hydrate(db: Database.Database, row: SelectedTrade): ArchiveTrade {
  const trade = getTradeRecord(db, row.id);
  const linked=db.prepare('SELECT snapshot_json FROM trade_signals WHERE trade_id=?').get(row.id) as {snapshot_json:string}|undefined;
  return { ...trade, signal:linked?JSON.parse(linked.snapshot_json):null, status: 'closed', closedAt: row.closedAt, accountName: row.accountName, strategyName: row.strategyName,
    initialRiskMinor: row.initialRiskMinor, rMultiple: row.rMultiple, session: row.session, sessionSource: row.sessionSource, executionEditable: row.executionEditable };
}
export function listArchive(db: Database.Database, request: unknown): ArchiveSnapshot {
  const query = parseQuery(request);
  return db.transaction(() => {
    const settings = getSessionSettings(db), rows = selectedTrades(db, query, settings), page = Math.min(query.page, Math.max(1, Math.ceil(rows.length / query.pageSize)));
    const language = getSettings(db).language;
    const strategies = (db.prepare('SELECT id,name,translations_json AS translations FROM strategies ORDER BY name,id').all() as { id: string; name: string; translations: string | null }[])
      .map(row => ({ id: row.id, name: localizedName(row.name, row.translations, language) }));
    return { trades: rows.slice((page - 1) * query.pageSize, page * query.pageSize).map(row => hydrate(db, row)), total: rows.length, page, pageSize: query.pageSize,
      performance: calculateArchivePerformance(rows), mistakes: calculateMistakeStats(rows, query.trendPeriod, settings.utcOffsetMinutes), sessions: settings,
      calendar: archiveCalendar(rows,settings.utcOffsetMinutes,query.calendarMonth),
      options: { accounts: db.prepare('SELECT id,name,currency FROM accounts ORDER BY name,id').all() as ArchiveSnapshot['options']['accounts'], strategies,
        symbols: (db.prepare("SELECT DISTINCT symbol FROM trades WHERE status='closed' AND archive_deleted_at IS NULL ORDER BY symbol").all() as { symbol: string }[]).map(row => row.symbol), mistakes: listMistakes(db) } };
  })();
}
export function getArchiveTrade(db: Database.Database, request: unknown): ArchiveTrade {
  const row = record(request, ['id']), id = text(row.id);
  const stored = db.prepare(`${select} WHERE t.id=? AND t.status='closed' AND t.archive_deleted_at IS NULL`).get(id) as ArchiveRow | undefined;
  if (!stored) throw new Error('TRADE_NOT_FOUND');
  return hydrate(db, decorate(stored, getSessionSettings(db), getSettings(db).language));
}
function assertRevision(trade: TradeRecord, input: TradeRevision) { if (trade.updatedAt !== input.expectedUpdatedAt) throw new Error('TRADE_CONFLICT'); }
export function updateArchiveExecution(db: Database.Database, request: unknown): ArchiveTrade {
  const row = record(request, ['id', 'expectedUpdatedAt', 'entry', 'stopLoss', 'takeProfit', 'exitPrice', 'lots', 'pnlMinor', 'openedAt', 'closedAt', 'initialRiskMinor']);
  const positive = (value: unknown) => numeric(value, Number.MIN_VALUE, 1e12);
  const input: ArchiveExecutionUpdate = { ...revision(row), entry: positive(row.entry), stopLoss: row.stopLoss === null ? null : positive(row.stopLoss),
    takeProfit: row.takeProfit === null ? null : positive(row.takeProfit), exitPrice: positive(row.exitPrice), lots: positive(row.lots),
    pnlMinor: numeric(row.pnlMinor, -1e12, 1e12, true), openedAt: timestamp(row.openedAt), closedAt: timestamp(row.closedAt),
    initialRiskMinor: row.initialRiskMinor === null ? null : numeric(row.initialRiskMinor, 1, 1e12, true) };
  if (Date.parse(input.closedAt) < Date.parse(input.openedAt) || Date.parse(input.closedAt) > Date.now() + 60_000) throw new Error('VALIDATION_ERROR');
  return db.transaction(() => {
    const trade = getArchiveTrade(db, { id: input.id }); assertRevision(trade, input);
    if (!trade.executionEditable) throw new Error('BROKER_READ_ONLY');
    const flags = new Set(trade.complianceFlags);
    if (trade.isPlanned) {
      if (trade.initialRiskMinor !== input.initialRiskMinor || !trade.validUntil || Date.parse(input.openedAt) < Date.parse(trade.createdAt) || Date.parse(input.openedAt) > Date.parse(trade.validUntil)) throw new Error('VALIDATION_ERROR');
      const frozen = db.prepare('SELECT entry_tolerance AS entryTolerance,lot_deviation_percent AS lotDeviationPercent FROM trades WHERE id=?').get(trade.id) as { entryTolerance: number; lotDeviationPercent: number };
      for (const flag of evaluateTradeCompliance({ id: trade.id, accountId: trade.accountId, symbol: trade.symbol, side: trade.side, status: trade.status,
        createdAt: trade.createdAt, validUntil: trade.validUntil, entry: trade.planEntry!, stopLoss: trade.planSl!, takeProfit: trade.planTp!, lots: trade.planLots!, ...frozen },
      { accountId: trade.accountId, symbol: trade.symbol, side: trade.side, openedAt: input.openedAt, entry: input.entry, lots: input.lots, stopLoss: input.stopLoss, takeProfit: input.takeProfit })) flags.add(flag);
    }
    db.prepare(`UPDATE trades SET entry_price=?,stop_loss=?,take_profit=?,exit_price=?,volume=?,pnl_minor=?,opened_at=?,closed_at=?,initial_risk_minor=?,compliance_flags_json=?,updated_at=? WHERE id=?`)
      .run(input.entry, input.stopLoss, input.takeProfit, input.exitPrice, input.lots, input.pnlMinor, input.openedAt, input.closedAt, input.initialRiskMinor, JSON.stringify([...flags]), nextRevision(trade.updatedAt), trade.id);
    return getArchiveTrade(db, { id: trade.id });
  })();
}
export function deleteArchiveTrade(db: Database.Database, request: unknown): { id: string } {
  const input = revision(record(request, ['id', 'expectedUpdatedAt']));
  return db.transaction(() => {
    const trade = getArchiveTrade(db, { id: input.id }); assertRevision(trade, input);
    const at = nextRevision(trade.updatedAt);
    db.prepare('UPDATE trades SET archive_deleted_at=?,updated_at=?,match_suppressed=1 WHERE id=?').run(at, at, trade.id);
    return { id: trade.id };
  })();
}
export function tagTradeMistakes(db: Database.Database, request: unknown): TradeRecord {
  const row = record(request, ['id', 'expectedUpdatedAt', 'mistakeIds']), input = revision(row);
  return db.transaction(() => {
    const trade = getTradeRecord(db, input.id); assertRevision(trade, input);
    if (trade.status !== 'open' && trade.status !== 'closed') throw new Error('INVALID_STATE');
    if ((db.prepare('SELECT archive_deleted_at FROM trades WHERE id=?').get(trade.id) as { archive_deleted_at: string | null }).archive_deleted_at !== null) throw new Error('TRADE_NOT_FOUND');
    validateTradeMistakeIds(db, trade.id, row.mistakeIds);
    const ids = row.mistakeIds as string[], at = nextRevision(trade.updatedAt);
    // Keep original association timestamps for retained tags.
    const previous = db.prepare('SELECT mistake_id FROM trade_mistakes WHERE trade_id=?').all(trade.id) as { mistake_id: string }[];
    for (const item of previous) if (!ids.includes(item.mistake_id)) db.prepare('DELETE FROM trade_mistakes WHERE trade_id=? AND mistake_id=?').run(trade.id, item.mistake_id);
    for (const id of ids) db.prepare('INSERT OR IGNORE INTO trade_mistakes(trade_id,mistake_id,created_at) VALUES (?,?,?)').run(trade.id, id, at);
    db.prepare('UPDATE trades SET updated_at=? WHERE id=?').run(at, trade.id);
    return getTradeRecord(db, trade.id);
  })();
}
function csvText(value: string | null): string {
  const text = value ?? '';
  // Quote every field and neutralize spreadsheet formulas, including whitespace-prefixed ones.
  const safe = /^[\s\uFEFF]*[=+@-]/u.test(text) || /^[\t\r\n]/u.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}
export function exportArchiveCsv(db: Database.Database, request: unknown): { csv: string; count: number } {
  const query = parseQuery(request);
  return db.transaction(() => {
    const selected = selectedTrades(db, query, getSessionSettings(db)), language = getSettings(db).language;
    const mistakes = new Map(listMistakes(db).map(item => [item.id, language === 'kk' ? item.nameKk : item.nameRu]));
    const lines = ['id,closed_at,opened_at,account,account_currency,symbol,side,strategy,source,entry,stop_loss,take_profit,exit_price,lots,pnl,initial_risk,r_multiple,session,session_source,mistakes,screenshot_id,setup,notes,emotion_rating,emotion_text'];
    let bytes = Buffer.byteLength(lines[0]!, 'utf8') + 5; // UTF-8 BOM and header CRLF.
    for (const row of selected) {
      const trade = hydrate(db, row);
      const line = [csvText(trade.id), csvText(trade.closedAt), csvText(trade.openedAt), csvText(trade.accountName), csvText(trade.currency), csvText(trade.symbol), csvText(trade.side), csvText(trade.strategyName), csvText(trade.source),
        trade.entry, trade.stopLoss ?? '', trade.takeProfit ?? '', trade.exitPrice ?? '', trade.lots, formatMoneyInput(trade.pnlMinor), trade.initialRiskMinor === null ? '' : formatMoneyInput(trade.initialRiskMinor), trade.rMultiple ?? '', csvText(trade.session), csvText(trade.sessionSource),
        csvText(trade.mistakeIds.map(id => mistakes.get(id) ?? id).join('; ')), csvText(trade.screenshotId), csvText(trade.setup), csvText(trade.notes), trade.emotionRating ?? '', csvText(trade.emotionText)].join(',');
      bytes += Buffer.byteLength(line, 'utf8') + 2;
      if (bytes > 20 * 1024 * 1024) throw new Error('EXPORT_TOO_LARGE');
      lines.push(line);
    }
    return { csv: `\uFEFF${lines.join('\r\n')}\r\n`, count: selected.length };
  })();
}
