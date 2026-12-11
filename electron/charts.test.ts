import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, runMigrations } from './db.js';
import { migrations } from './migrations/index.js';
import type { CredentialCipher } from './broker-security.js';
import { createChartDrawing, deleteChartDrawing, getChartContext, getChartSettings, listChartDrawings, listChartOpenTrades, readForexApiKey, setChartSettings, updateChartDrawing } from './charts.js';
import type { ChartDrawingInput } from '../shared/charts.js';

let db: Database.Database;
const at = '2026-10-13T10:00:00.000Z';
const input: ChartDrawingInput = { provider: 'binance', symbol: 'BTCUSDT', kind: 'trend', points: [{ time: 60, price: 100 }, { time: 120, price: 110 }], text: '', color: '#aabbcc' };
const cipher: CredentialCipher = { available: () => true, encrypt: value => Buffer.from(`sealed:${[...value].reverse().join('')}`), decrypt: value => [...value.toString().slice(7)].reverse().join('') };
function account(id = 'a') { db.prepare("INSERT INTO accounts(id,name,type,currency,starting_balance_minor,created_at,updated_at) VALUES (?,?,'demo','USD',10000,?,?)").run(id, id, at, at); }
function trade(id: string, symbol: string, status = 'open', extra = '') {
  db.prepare(`INSERT INTO trades(id,account_id,symbol,side,status,volume,entry_price,opened_at,closed_at,created_at,updated_at,source,archive_deleted_at)
    VALUES (?,'a',?,'buy',?,1,100,?,?,?,?,'mt5',?)`).run(id, symbol, status, at, status === 'closed' ? at : null, at, at, extra || null);
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(at); db = openDatabase(':memory:'); });
afterEach(() => { db.close(); vi.useRealTimers(); });

describe('chart drawings repository', () => {
  it('stores every drawing type without any account and isolates by provider/instrument', () => {
    const created = createChartDrawing(db, input);
    createChartDrawing(db, { ...input, provider: 'forex' });
    createChartDrawing(db, { ...input, symbol: 'ETHUSDT' });
    for (const kind of ['horizontal', 'text', 'rectangle', 'fib'] as const) createChartDrawing(db, { ...input, kind, points: kind === 'text' || kind === 'horizontal' ? input.points.slice(0, 1) : input.points, text: kind === 'text' ? 'Уровень' : '' });
    expect(listChartDrawings(db, { provider: 'binance', symbol: ' btcusdt ' })).toHaveLength(5);
    expect(listChartDrawings(db, { provider: 'forex', symbol: 'BTCUSDT' })).toHaveLength(1);
    expect(db.prepare('SELECT account_id,trade_id,timeframe FROM drawings WHERE id=?').get(created.id)).toEqual({ account_id: null, trade_id: null, timeframe: '' });
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('moves coordinates with optimistic revision guards, then deletes', () => {
    const created = createChartDrawing(db, input);
    const changed = updateChartDrawing(db, { ...input, id: created.id, updatedAt: created.updatedAt, points: [{ time: 180, price: 200 }, { time: 240, price: 220 }], text: 'Note', color: '#112233' });
    expect(changed.updatedAt).toBe('2026-10-13T10:00:00.001Z');
    expect(changed.points[0]).toEqual({ time: 180, price: 200 });
    expect(() => updateChartDrawing(db, { ...input, id: created.id, updatedAt: created.updatedAt })).toThrow('DRAWING_CONFLICT');
    expect(() => deleteChartDrawing(db, { id: created.id, updatedAt: created.updatedAt })).toThrow('DRAWING_CONFLICT');
    expect(deleteChartDrawing(db, { id: changed.id, updatedAt: changed.updatedAt })).toEqual({ id: changed.id });
    expect(() => deleteChartDrawing(db, { id: changed.id, updatedAt: changed.updatedAt })).toThrow('DRAWING_NOT_FOUND');
  });
  it('cannot transfer an existing drawing to a different owner or drawing kind', () => {
    const created = createChartDrawing(db, input);
    for (const override of [{ provider: 'forex' }, { symbol: 'ETHUSDT' }, { kind: 'fib' }]) {
      expect(() => updateChartDrawing(db, { ...input, ...override, id: created.id, updatedAt: created.updatedAt })).toThrow('VALIDATION_ERROR');
    }
    expect(listChartDrawings(db, { provider: 'binance', symbol: 'BTCUSDT' })[0]).toEqual(created);
  });
  it('validates exact payloads and coordinates before writing', () => {
    for (const payload of [{ ...input, accountId: 'a' }, { ...input, points: [{ time: 60, price: Infinity }] }, { ...input, color: 'url(file:///secret)' }, { ...input, kind: 'script' }]) expect(() => createChartDrawing(db, payload)).toThrow('VALIDATION_ERROR');
    expect(() => listChartDrawings(db, { provider: 'binance', symbol: 'BTCUSDT', timeframe: 'M1' })).toThrow('VALIDATION_ERROR');
    expect(db.prepare('SELECT count(*) AS n FROM drawings').get()).toEqual({ n: 0 });
  });
  it('caps drawings per provider/instrument without blocking other instruments', () => {
    for (let n = 0; n < 200; n++) createChartDrawing(db, input);
    expect(() => createChartDrawing(db, input)).toThrow('DRAWING_LIMIT');
    expect(createChartDrawing(db, { ...input, symbol: 'ETHUSDT' }).symbol).toBe('ETHUSDT');
  });
  it('upgrades legacy attachments without deleting or exposing them as chart drawings', () => {
    db.close(); db = openDatabase(':memory:', migrations.slice(0, 8)); account(); trade('t', 'EURUSD');
    db.prepare("INSERT INTO drawings(id,account_id,trade_id,symbol,timeframe,kind,data_json,created_at,updated_at) VALUES ('legacy','a','t','EURUSD','H1','old-tool','{\"old\":true}',?,?)").run(at, at);
    runMigrations(db);
    expect(db.prepare('SELECT account_id,trade_id,data_json,provider FROM drawings').get()).toEqual({ account_id: 'a', trade_id: 't', data_json: '{"old":true}', provider: null });
    expect(listChartDrawings(db, { provider: 'forex', symbol: 'EURUSD' })).toEqual([]);
    expect(() => deleteChartDrawing(db, { id: 'legacy', updatedAt: at })).toThrow('DRAWING_NOT_FOUND');
    expect(db.pragma('foreign_key_check')).toEqual([]);
    const drawing = createChartDrawing(db, input);
    account('b');
    expect(() => db.prepare("UPDATE drawings SET account_id='b' WHERE id=?").run(drawing.id)).toThrow('instrument scoped');
    expect(() => db.exec("UPDATE drawings SET account_id='b' WHERE id='legacy'")).toThrow('Trade/account mismatch');
    db.exec("DELETE FROM accounts WHERE id='a'");
    expect(db.prepare('SELECT id FROM drawings').all()).toEqual([{ id: drawing.id }]);
    runMigrations(db);
  });
});

describe('chart settings and trade overlays', () => {
  it('encrypts Forex keys and never returns their value through chart context', () => {
    expect(getChartSettings(db)).toEqual({ forexApiKeyConfigured: false, forexStub: true });
    const secret = 'test-private-api-key';
    const saved = setChartSettings(db, { apiKey: secret }, cipher);
    expect(saved).toEqual({ forexApiKeyConfigured: true, forexStub: true });
    expect(JSON.stringify(getChartContext(db))).not.toContain(secret);
    expect(JSON.stringify(db.prepare('SELECT * FROM settings').all())).not.toContain(secret);
    expect(readForexApiKey(db, cipher)).toBe(secret);
    expect(setChartSettings(db, { apiKey: null }, { ...cipher, available: () => false })).toEqual({ forexApiKeyConfigured: false, forexStub: true });
    expect(readForexApiKey(db, cipher)).toBeNull();
  });
  it('fails closed on encryption errors, preserves the old key, and sanitizes decrypt errors', () => {
    setChartSettings(db, { apiKey: 'old-key' }, cipher);
    for (const broken of [{ ...cipher, available: () => false }, { ...cipher, encrypt: () => { throw new Error('secret-key-path'); } }]) expect(() => setChartSettings(db, { apiKey: 'new-key' }, broken)).toThrow('ENCRYPTION_UNAVAILABLE');
    expect(readForexApiKey(db, cipher)).toBe('old-key');
    expect(() => readForexApiKey(db, { ...cipher, decrypt: () => { throw new Error('secret'); } })).toThrow('ENCRYPTION_UNAVAILABLE');
    for (const request of [{ apiKey: '' }, { apiKey: 'x\nkey' }, { apiKey: 'key', url: 'https://other' }]) expect(() => setChartSettings(db, request, cipher)).toThrow('VALIDATION_ERROR');
    expect(() => getChartContext(db, {})).toThrow('VALIDATION_ERROR');
  });
  it('uses the existing configured session times and UTC offset', () => {
    const context = getChartContext(db);
    const stored = db.prepare("SELECT value FROM settings WHERE key='archive_sessions'").get() as { value: string };
    expect(context.sessions).toEqual(JSON.parse(stored.value));
  });
  it('shows open trades with supported broker suffixes, without conflating USD with USDT', () => {
    account(); trade('gold', 'XAUUSDm'); trade('gold-dot', 'XAUUSD.'); trade('usd', 'BTCUSD'); trade('usdt', 'BTCUSDT'); trade('closed', 'XAUUSD', 'closed'); trade('planned', 'XAUUSD', 'planned'); trade('hidden', 'XAUUSD', 'open', at);
    db.exec("UPDATE trades SET stop_loss=90,take_profit=120,floating_pnl_minor=250 WHERE id='gold'");
    expect(listChartOpenTrades(db, { symbol: 'XAUUSD' }).map(row => row.id).sort()).toEqual(['gold', 'gold-dot']);
    expect(listChartOpenTrades(db, { symbol: 'XAUUSD' }).find(row => row.id === 'gold')).toMatchObject({ entry: 100, stopLoss: 90, takeProfit: 120, floatingPnlMinor: 250, currency: 'USD', source: 'mt5' });
    expect(listChartOpenTrades(db, { symbol: 'BTCUSDT' }).map(row => row.id)).toEqual(['usdt']);
    expect(() => listChartOpenTrades(db, { symbol: 'BTCUSDT', provider: 'binance' })).toThrow('VALIDATION_ERROR');
  });
});
