import type Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, runMigrations } from './db.js';
import { listInstruments, updateInstrumentSpecs } from './instruments.js';
import { registerInstrumentsIpc } from './ipc/instruments.js';

const ipc = vi.hoisted(() => ({ handlers: new Map<string, (event: object, request: unknown) => unknown>() }));
vi.mock('electron', () => ({ ipcMain: { handle: (channel: string, handler: (event: object, request: unknown) => unknown) => ipc.handlers.set(channel, handler) } }));

const connections: Database.Database[] = [];
const directories: string[] = [];
function connect(path = ':memory:') {
  const db = openDatabase(path);
  connections.push(db);
  return db;
}
function update(db: Database.Database, symbol = 'EURUSD') {
  const instrument = listInstruments(db).find(row => row.symbol === symbol)!;
  return {
    id: instrument.id, expectedUpdatedAt: instrument.updatedAt,
    contractSize: 100_000, pipSize: 0.0001, pipValue: 10,
    pipValueCurrency: 'USD', minLot: 0.01, lotStep: 0.01,
  };
}

afterEach(() => {
  ipc.handlers.clear();
  vi.useRealTimers();
  for (const db of connections.splice(0)) if (db.open) db.close();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('instrument IPC boundary', () => {
  it('exposes the shared channels and typed success/validation results', () => {
    const db = connect();
    registerInstrumentsIpc(db, () => true);
    expect(ipc.handlers.get('instruments:list')!({}, undefined)).toHaveLength(7);
    expect(ipc.handlers.get('instruments:update')!({}, { ...update(db), pipValue: 11 })).toMatchObject({
      ok: true, value: { symbol: 'EURUSD', pipValue: 11, specificationStatus: 'verified' },
    });
    expect(ipc.handlers.get('instruments:update')!({}, { ...update(db), pipValue: 0 }))
      .toEqual({ ok: false, error: 'VALIDATION_ERROR' });
  });

  it('sanitizes unexpected database failures rather than returning internal diagnostics', () => {
    const db = connect();
    const payload = update(db);
    registerInstrumentsIpc(db, () => true);
    db.close();
    expect(ipc.handlers.get('instruments:update')!({}, payload)).toEqual({ ok: false, error: 'INSTRUMENT_SAVE_FAILED' });
  });

  it('rejects untrusted senders before reading or mutating specifications', () => {
    const db = connect();
    const before = listInstruments(db);
    registerInstrumentsIpc(db, () => false);
    expect(() => ipc.handlers.get('instruments:list')!({}, undefined)).toThrow('Untrusted IPC sender');
    expect(() => ipc.handlers.get('instruments:update')!({}, { ...update(db), pipValue: 11 })).toThrow('Untrusted IPC sender');
    expect(listInstruments(db)).toEqual(before);
  });
});

describe('instrument specifications repository', () => {
  it('lists all seeded instruments and retains unavailable values and original provenance', () => {
    const db = connect();
    const instruments = listInstruments(db, undefined);
    expect(instruments.map(row => row.symbol)).toEqual(['BTCUSDT', 'EURUSD', 'GBPUSD', 'NAS100', 'US30', 'USDJPY', 'XAUUSD']);
    expect(instruments.find(row => row.symbol === 'USDJPY')).toMatchObject({
      contractSize: 100_000, pipSize: 0.01, pipValue: 1000, pipValueCurrency: 'JPY', quoteCurrency: 'JPY', specificationStatus: 'reference',
    });
    expect(instruments.filter(row => row.specificationStatus === 'unavailable')).toHaveLength(4);
    for (const row of instruments.filter(row => row.specificationStatus === 'unavailable')) {
      expect(row).toMatchObject({ contractSize: null, pipSize: null, pipValue: null, minLot: null, lotStep: null });
      expect(row.sourceUrl).toMatch(/^https:\/\//);
      expect(row.specificationNote.length).toBeGreaterThan(0);
    }
  });

  it.each([null, {}, [], '', { id: 'instrument:EURUSD' }])('accepts only an undefined list payload: %j', (request) => {
    const db = connect();
    expect(() => listInstruments(db, request)).toThrow('VALIDATION_ERROR');
  });

  it('saves complete user specifications without changing symbol identity or source provenance', () => {
    const db = connect();
    const before = listInstruments(db).find(row => row.symbol === 'XAUUSD')!;
    const saved = updateInstrumentSpecs(db, {
      ...update(db, 'XAUUSD'), contractSize: 100, pipSize: 0.1, pipValue: 10, minLot: 0.05, lotStep: 0.05,
    });
    expect(saved).toMatchObject({
      id: before.id, symbol: before.symbol, displayName: before.displayName, assetClass: before.assetClass,
      quoteCurrency: before.quoteCurrency, broker: before.broker, brokerSymbol: before.brokerSymbol,
      sourceUrl: before.sourceUrl, createdAt: before.createdAt,
      contractSize: 100, pipSize: 0.1, pipValue: 10, minLot: 0.05, lotStep: 0.05, specificationStatus: 'verified',
    });
    expect(saved.specificationNote).toContain('User-confirmed');
    expect(saved.specificationNote).toContain('not independently broker-verified');
    expect(saved.specificationNote.endsWith(before.specificationNote)).toBe(true);
    expect(Date.parse(saved.updatedAt)).toBeGreaterThan(Date.parse(before.updatedAt));
    expect(listInstruments(db)).toHaveLength(7);
    expect(listInstruments(db).find(row => row.id === saved.id)).toEqual(saved);
    const resaved = updateInstrumentSpecs(db, { ...update(db, 'XAUUSD'), pipValue: 12 });
    expect(resaved.specificationNote).toBe(saved.specificationNote);
  });

  it('allows a different pip-value currency while quote currency remains fixed', () => {
    const db = connect();
    const saved = updateInstrumentSpecs(db, { ...update(db, 'USDJPY'), pipSize: 0.01, pipValue: 7, pipValueCurrency: 'USD' });
    expect(saved).toMatchObject({ quoteCurrency: 'JPY', pipValueCurrency: 'USD', pipValue: 7 });
    expect(() => updateInstrumentSpecs(db, { ...update(db, 'USDJPY'), quoteCurrency: 'USD' })).toThrow('VALIDATION_ERROR');
  });

  it('rejects stale revisions and advances revisions even with a frozen or reversed system clock', () => {
    const db = connect();
    const original = update(db);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(original.expectedUpdatedAt));
    const first = updateInstrumentSpecs(db, { ...original, pipValue: 11 });
    expect(Date.parse(first.updatedAt)).toBe(Date.parse(original.expectedUpdatedAt) + 1);
    expect(() => updateInstrumentSpecs(db, { ...original, pipValue: 12 })).toThrow('INSTRUMENT_CONFLICT');
    expect(listInstruments(db).find(row => row.id === first.id)?.pipValue).toBe(11);
    vi.setSystemTime(new Date('2020-01-01T00:00:00.000Z'));
    const second = updateInstrumentSpecs(db, { ...update(db), pipValue: 13 });
    expect(Date.parse(second.updatedAt)).toBe(Date.parse(first.updatedAt) + 1);
    expect(second.pipValue).toBe(13);
  });

  it('preserves saved user specifications after reopen and migration rerun', () => {
    const directory = mkdtempSync(join(tmpdir(), 'traderapp-instruments-'));
    directories.push(directory);
    const path = join(directory, 'test.sqlite');
    const db = connect(path);
    const saved = updateInstrumentSpecs(db, { ...update(db, 'BTCUSDT'), contractSize: 1, pipSize: 0.01, pipValue: 0.01, pipValueCurrency: 'USDT' });
    db.close();
    const reopened = connect(path);
    runMigrations(reopened);
    expect(listInstruments(reopened).find(row => row.id === saved.id)).toEqual(saved);
    expect(saved).toMatchObject({ symbol: 'BTCUSDT', brokerSymbol: null, quoteCurrency: 'USDT' });
  });

  it.each(['contractSize', 'pipSize', 'pipValue', 'minLot', 'lotStep'])('rejects invalid %s numbers without changing an unavailable instrument', (field) => {
    const db = connect();
    const original = listInstruments(db).find(row => row.symbol === 'XAUUSD')!;
    for (const value of [0, -1, null, undefined, NaN, Infinity, -Infinity, '0.01', true, 1e20, 1e-20]) {
      expect(() => updateInstrumentSpecs(db, { ...update(db, 'XAUUSD'), [field]: value })).toThrow('VALIDATION_ERROR');
      expect(listInstruments(db).find(row => row.id === original.id)).toEqual(original);
    }
  });

  it.each([
    { pipValueCurrency: 'usd' }, { pipValueCurrency: 'CHF' }, { pipValueCurrency: '' }, { pipValueCurrency: null },
    { expectedUpdatedAt: '' }, { expectedUpdatedAt: '2026-02-30T00:00:00.000Z' },
    { expectedUpdatedAt: '2026-10-13' }, { expectedUpdatedAt: null },
    { id: '' }, { id: ' instrument:EURUSD' }, { id: 'x'.repeat(101) }, { id: 'bad\0id' },
    { specificationStatus: 'verified' }, { sourceUrl: 'https://example.com' },
  ])('rejects malformed metadata or attempts to change immutable fields: %j', (override) => {
    const db = connect();
    const before = listInstruments(db);
    expect(() => updateInstrumentSpecs(db, { ...update(db), ...override })).toThrow('VALIDATION_ERROR');
    expect(listInstruments(db)).toEqual(before);
  });

  it.each([undefined, null, [], 'instrument:EURUSD', {}])('rejects malformed update payloads: %j', (request) => {
    expect(() => updateInstrumentSpecs(connect(), request)).toThrow('VALIDATION_ERROR');
  });

  it('requires every numeric field and reports missing instruments without interpolating IDs into SQL', () => {
    const db = connect();
    const { lotStep: _omitted, ...incomplete } = update(db);
    expect(() => updateInstrumentSpecs(db, incomplete)).toThrow('VALIDATION_ERROR');
    expect(() => updateInstrumentSpecs(db, { ...update(db), id: "missing'; DROP TABLE instruments; --" })).toThrow('INSTRUMENT_NOT_FOUND');
    expect(listInstruments(db)).toHaveLength(7);
  });
});
