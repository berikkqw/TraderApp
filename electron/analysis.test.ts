import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureAnalysis, getAnalysisContext } from './analysis.js';
import { openDatabase, runMigrations } from './db.js';
import { migrations } from './migrations/index.js';
import { registerAnalysisIpc } from './ipc/analysis.js';
import { cloneStrategy, createStrategy, deleteStrategy, getStrategy, updateStrategy } from './strategies.js';

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (event: IpcMainInvokeEvent, request?: unknown) => unknown>() }));
vi.mock('electron', () => ({ ipcMain: { handle: (channel: string, callback: (event: IpcMainInvokeEvent, request?: unknown) => unknown) => handlers.set(channel, callback) } }));
let db: Database.Database;
const create = (name = 'Custom SMC wording does not select an analyzer') => createStrategy(db, { name, description: '', markets: [], timeframes: [], rules: [] }).strategy;
const contextConfig = (id: string) => getAnalysisContext(db).strategies.find(item => item.strategy.id === id)!.config;
beforeEach(() => { db = openDatabase(':memory:'); handlers.clear(); });
afterEach(() => { if (db.open) db.close(); });

describe('analysis strategy associations', () => {
  it('seeds template associations while custom checklist prose remains unconfigured', () => {
    expect(getAnalysisContext(db).strategies.map(row => row.config.analyzerId).sort()).toEqual(['ict', 'ict', 'ict2', null, null, 'smc', 'snr', 'trend']);
    const strategy = create();
    expect(contextConfig(strategy.id)).toEqual({ strategyId: strategy.id, analyzerId: null, revision: 0 });
    expect(getAnalysisContext(db).sessions.utcOffsetMinutes).toBe(300);
  });
  it('upgrades Step9 data additively and preserves configured values on migration rerun', () => {
    db.close(); db = openDatabase(':memory:', migrations.slice(0, 9));
    const strategy = create();
    runMigrations(db);
    expect(contextConfig(strategy.id).analyzerId).toBeNull();
    configureAnalysis(db, { strategyId: strategy.id, analyzerId: 'snr', expectedRevision: 0 });
    runMigrations(db);
    expect(contextConfig(strategy.id)).toMatchObject({ analyzerId: 'snr', revision: 1 });
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('stores and clears mappings using optimistic revision checks without editing checklists', () => {
    const strategy = create();
    expect(configureAnalysis(db, { strategyId: strategy.id, analyzerId: 'smc', expectedRevision: 0 })).toMatchObject({ analyzerId: 'smc', revision: 1 });
    expect(() => configureAnalysis(db, { strategyId: strategy.id, analyzerId: 'ict', expectedRevision: 0 })).toThrow('ANALYSIS_CONFIG_CONFLICT');
    expect(contextConfig(strategy.id).analyzerId).toBe('smc');
    configureAnalysis(db, { strategyId: strategy.id, analyzerId: null, expectedRevision: 1 });
    expect(contextConfig(strategy.id)).toMatchObject({ analyzerId: null, revision: 2 });
    expect(getStrategy(db, { id: strategy.id }).strategy).toEqual(strategy);
  });
  it('preserves mappings when checklist text is edited', () => {
    const strategy = create();
    configureAnalysis(db, { strategyId: strategy.id, analyzerId: 'snr', expectedRevision: 0 });
    updateStrategy(db, { id: strategy.id, expectedUpdatedAt: strategy.updatedAt, name: 'Renamed', description: '', markets: [], timeframes: [], rules: [] });
    expect(contextConfig(strategy.id)).toMatchObject({ analyzerId: 'snr', revision: 1 });
  });
  it('clones template/custom associations and keeps explicit null when cleared', () => {
    const template = getAnalysisContext(db).strategies.find(row => row.config.analyzerId === 'smc')!.strategy;
    const clone = cloneStrategy(db, { id: template.id, expectedUpdatedAt: template.updatedAt, language: 'kk' }).strategy;
    expect(contextConfig(clone.id)).toMatchObject({ analyzerId: 'smc', revision: 1 });
    configureAnalysis(db, { strategyId: clone.id, analyzerId: 'snr', expectedRevision: 1 });
    const next = cloneStrategy(db, { id: clone.id, expectedUpdatedAt: clone.updatedAt, language: 'ru' }).strategy;
    expect(contextConfig(next.id).analyzerId).toBe('snr');
    configureAnalysis(db, { strategyId: template.id, analyzerId: null, expectedRevision: 1 });
    const disabled = cloneStrategy(db, { id: template.id, expectedUpdatedAt: template.updatedAt, language: 'ru' }).strategy;
    expect(contextConfig(disabled.id)).toMatchObject({ analyzerId: null, revision: 1 });
  });
  it('deletes association rows with their custom strategy', () => {
    const strategy = create(); configureAnalysis(db, { strategyId: strategy.id, analyzerId: 'ict', expectedRevision: 0 });
    deleteStrategy(db, { id: strategy.id, expectedUpdatedAt: strategy.updatedAt });
    expect(db.prepare('SELECT * FROM strategy_analysis WHERE strategy_id=?').get(strategy.id)).toBeUndefined();
  });
  it('keeps database constraints independent of renderer validation', () => {
    expect(() => db.exec("INSERT INTO strategy_analysis(strategy_id, analyzer_id) VALUES ('missing','smc')")).toThrow();
    const strategy = create();
    for (const [id, revision] of [['unknown', 1], ['smc', 0], ['smc', 1.5]]) {
      expect(() => db.prepare('INSERT INTO strategy_analysis(strategy_id, analyzer_id, revision) VALUES (?,?,?)').run(strategy.id, id, revision)).toThrow();
    }
  });
  it.each([null, {}, [], { extra: true }, { strategyId: '' }, { strategyId: ' bad ' }, { strategyId: 'bad\n' },
    { analyzerId: 'unknown' }, { analyzerId: 1 }, { analyzerId: undefined }, { expectedRevision: -1 },
    { expectedRevision: 0.5 }, { expectedRevision: Number.MAX_SAFE_INTEGER }, { expectedRevision: '0' }])('rejects malformed configuration %j', patch => {
    const strategy = create();
    const payload = patch && !Array.isArray(patch) ? { strategyId: strategy.id, analyzerId: 'snr', expectedRevision: 0, ...patch } : patch;
    // The empty object itself is invalid; a merged empty patch would be valid.
    expect(() => configureAnalysis(db, patch && !Array.isArray(patch) && !Object.keys(patch).length ? {} : payload)).toThrow('VALIDATION_ERROR');
  });
});

describe('analysis typed IPC boundaries', () => {
  it('rejects untrusted senders before any association changes', () => {
    registerAnalysisIpc(db, () => false);
    for (const handler of handlers.values()) expect(() => handler({} as IpcMainInvokeEvent)).toThrow('Untrusted IPC sender');
    expect(getAnalysisContext(db).strategies).toHaveLength(8);
  });
  it('returns typed errors and hides unexpected database details', () => {
    registerAnalysisIpc(db, () => true);
    const invoke = (channel: string, request?: unknown) => handlers.get(channel)!({} as IpcMainInvokeEvent, request);
    expect(invoke('analysis:context')).toMatchObject({ ok: true });
    expect(invoke('analysis:context', {})).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    expect(invoke('analysis:configure', { strategyId: 'missing', analyzerId: 'smc', expectedRevision: 0 })).toEqual({ ok: false, error: 'STRATEGY_NOT_FOUND' });
    const strategy = create();
    expect(invoke('analysis:configure', { strategyId: strategy.id, analyzerId: 'smc', expectedRevision: 0 })).toMatchObject({ ok: true });
    expect(invoke('analysis:configure', { strategyId: strategy.id, analyzerId: 'ict', expectedRevision: 0 })).toEqual({ ok: false, error: 'ANALYSIS_CONFIG_CONFLICT' });
    db.close();
    expect(invoke('analysis:context')).toEqual({ ok: false, error: 'ANALYSIS_CONFIG_FAILED' });
  });
});
