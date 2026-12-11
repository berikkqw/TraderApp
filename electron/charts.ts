import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { ChartContext, ChartDrawing, ChartDrawingInput, ChartOpenTrade, ChartSettings } from '../shared/charts.js';
import { validateChartDrawingInput, validateChartDrawingKey } from '../src/domain/chartDrawings.js';
import { normalizeTradeSymbol } from '../src/domain/tradeMatcher.js';
import { object, seal, type CredentialCipher } from './broker-security.js';
import { nextRevision, revision, text } from './journal-calendar-validation.js';
import { getSessionSettings } from './session-settings.js';

const keyName = 'chart_forex_api_key_encrypted';
export function getChartSettings(db: Database.Database): ChartSettings {
  return { forexApiKeyConfigured: !!db.prepare('SELECT 1 FROM settings WHERE key=?').get(keyName), forexStub: true };
}
export function getChartContext(db: Database.Database, request: unknown = undefined): ChartContext {
  if (request !== undefined) throw new Error('VALIDATION_ERROR');
  return { settings: getChartSettings(db), sessions: getSessionSettings(db) };
}
export function setChartSettings(db: Database.Database, request: unknown, cipher: CredentialCipher): ChartSettings {
  const { apiKey } = object(request, ['apiKey']);
  if (apiKey === null) { db.prepare('DELETE FROM settings WHERE key=?').run(keyName); return getChartSettings(db); }
  // eslint-disable-next-line no-control-regex -- API keys must not contain control characters.
  if (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.length > 2048 || /[\x00-\x1f\x7f]/.test(apiKey)) throw new Error('VALIDATION_ERROR');
  const encrypted = seal(cipher, apiKey.trim()).toString('base64');
  if (!encrypted) throw new Error('ENCRYPTION_UNAVAILABLE');
  db.prepare('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(keyName, encrypted);
  return getChartSettings(db);
}
/** Deliberately private to main-process provider construction. Never return this over IPC. */
export function readForexApiKey(db: Database.Database, cipher: CredentialCipher): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key=?').get(keyName) as { value: string } | undefined;
  if (!row) return null;
  if (!cipher.available()) throw new Error('ENCRYPTION_UNAVAILABLE');
  try {
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(row.value)) throw new Error();
    const value = cipher.decrypt(Buffer.from(row.value, 'base64'));
    // eslint-disable-next-line no-control-regex -- Validate decrypted key content before provider use.
    if (!value || value.length > 2048 || /[\x00-\x1f\x7f]/.test(value)) throw new Error();
    return value;
  } catch { throw new Error('ENCRYPTION_UNAVAILABLE'); }
}
type DrawingRow = { id: string; provider: 'binance' | 'forex'; symbol: string; kind: ChartDrawingInput['kind']; data_json: string; created_at: string; updated_at: string };
function drawing(row: DrawingRow): ChartDrawing {
  const data = JSON.parse(row.data_json) as Pick<ChartDrawingInput, 'points' | 'text' | 'color'>;
  const input = validateChartDrawingInput({ provider: row.provider, symbol: row.symbol, kind: row.kind, points: data.points, text: data.text, color: data.color });
  return { ...input, id: row.id, createdAt: row.created_at, updatedAt: row.updated_at };
}
function getDrawing(db: Database.Database, id: string): ChartDrawing {
  const row = db.prepare('SELECT * FROM drawings WHERE id=? AND provider IS NOT NULL').get(id) as DrawingRow | undefined;
  if (!row) throw new Error('DRAWING_NOT_FOUND');
  return drawing(row);
}
export function listChartDrawings(db: Database.Database, request: unknown): ChartDrawing[] {
  const key = validateChartDrawingKey(request);
  return (db.prepare('SELECT * FROM drawings WHERE provider=? AND symbol=? ORDER BY created_at,id').all(key.provider, key.symbol) as DrawingRow[]).map(drawing);
}
export function createChartDrawing(db: Database.Database, request: unknown): ChartDrawing {
  const value = validateChartDrawingInput(request);
  return db.transaction(() => {
    const count = (db.prepare('SELECT count(*) AS n FROM drawings WHERE provider=? AND symbol=?').get(value.provider, value.symbol) as { n: number }).n;
    if (count >= 200) throw new Error('DRAWING_LIMIT');
    const id = randomUUID(), now = new Date().toISOString();
    const data = JSON.stringify({ points: value.points, text: value.text, color: value.color });
    db.prepare(`INSERT INTO drawings(id,account_id,trade_id,symbol,timeframe,kind,data_json,created_at,updated_at,provider)
      VALUES (?,NULL,NULL,?,'',?,?,?,?,?)`).run(id, value.symbol, value.kind, data, now, now, value.provider);
    return getDrawing(db, id);
  })();
}
export function updateChartDrawing(db: Database.Database, request: unknown): ChartDrawing {
  const row = object(request, ['id', 'updatedAt', 'provider', 'symbol', 'kind', 'points', 'text', 'color']);
  const id = text(row.id), updatedAt = revision(row.updatedAt);
  const { id: _id, updatedAt: _updatedAt, ...data } = row;
  const value = validateChartDrawingInput(data);
  return db.transaction(() => {
    const current = getDrawing(db, id);
    if (current.updatedAt !== updatedAt) throw new Error('DRAWING_CONFLICT');
    // Moving a drawing changes its coordinates, never its owning instrument.
    if (current.provider !== value.provider || current.symbol !== value.symbol || current.kind !== value.kind) throw new Error('VALIDATION_ERROR');
    db.prepare('UPDATE drawings SET data_json=?,updated_at=? WHERE id=?').run(JSON.stringify({ points: value.points, text: value.text, color: value.color }), nextRevision(updatedAt), id);
    return getDrawing(db, id);
  })();
}
export function deleteChartDrawing(db: Database.Database, request: unknown): { id: string } {
  const row = object(request, ['id', 'updatedAt']);
  const id = text(row.id), updatedAt = revision(row.updatedAt);
  return db.transaction(() => {
    const current = getDrawing(db, id);
    if (current.updatedAt !== updatedAt) throw new Error('DRAWING_CONFLICT');
    db.prepare('DELETE FROM drawings WHERE id=?').run(id);
    return { id };
  })();
}
export function listChartOpenTrades(db: Database.Database, request: unknown): ChartOpenTrade[] {
  const row = object(request, ['symbol']);
  const symbol = text(row.symbol, 32);
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,31}$/.test(symbol)) throw new Error('VALIDATION_ERROR');
  const normalized = normalizeTradeSymbol(symbol);
  const trades = db.prepare(`SELECT t.id,t.account_id AS accountId,a.name AS accountName,t.symbol,t.side,
    t.entry_price AS entry,t.stop_loss AS stopLoss,t.take_profit AS takeProfit,t.volume AS lots,
    t.floating_pnl_minor AS floatingPnlMinor,a.currency,t.source
    FROM trades t JOIN accounts a ON a.id=t.account_id WHERE t.status='open' AND t.archive_deleted_at IS NULL ORDER BY t.opened_at,t.id`).all() as ChartOpenTrade[];
  return trades.filter(trade => normalizeTradeSymbol(trade.symbol) === normalized);
}
