import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyArchiveFilters, type ArchiveExportResult, type ArchiveQuery } from '../shared/archive.js';
import { openDatabase } from './db.js';
import { registerArchiveIpc } from './ipc/archive.js';

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (event: IpcMainInvokeEvent, request?: unknown) => unknown>() }));
vi.mock('electron', () => ({ ipcMain: { handle: (channel: string, handler: (event: IpcMainInvokeEvent, request?: unknown) => unknown) => handlers.set(channel, handler) } }));
const trusted = {} as IpcMainInvokeEvent;
const query: ArchiveQuery = { filters: emptyArchiveFilters, sortBy: 'date', sortDirection: 'desc', page: 1, pageSize: 25, trendPeriod: 'week' };
let db: Database.Database;
let save: ReturnType<typeof vi.fn<(csv: string, count: number) => Promise<ArchiveExportResult>>>;
beforeEach(() => {
  db = openDatabase(':memory:'); handlers.clear();
  save = vi.fn(async () => ({ cancelled: true, filePath: null, exported: 0 }));
  registerArchiveIpc(db, event => event === trusted, save);
});
afterEach(() => { if (db.open) db.close(); });
const invoke = (channel: string, request?: unknown) => handlers.get(channel)!(trusted, request);

describe('archive IPC boundary', () => {
  it('rejects every untrusted sender before repository or native dialog access', () => {
    for (const handler of handlers.values()) expect(() => handler({} as IpcMainInvokeEvent, query)).toThrow('Untrusted IPC sender');
    expect(save).not.toHaveBeenCalled();
  });
  it('returns an empty localized report through the trusted boundary', async () => {
    expect(await invoke('archive:list', query)).toMatchObject({ ok: true, value: { total: 0, trades: [], performance: { tradeCount: 0, winRate: null } } });
  });
  it('does not accept a renderer filesystem path or arbitrary SQL filter', async () => {
    expect(await invoke('archive:export', { ...query, filePath: 'C:\\somewhere\\data.csv' })).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    expect(await invoke('archive:list', { ...query, filters: { ...query.filters, sql: 'DELETE FROM trades' } })).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    expect(save).not.toHaveBeenCalled();
  });
  it('passes only generated CSV and count to the native save adapter and preserves cancellation', async () => {
    expect(await invoke('archive:export', query)).toEqual({ ok: true, value: { cancelled: true, filePath: null, exported: 0 } });
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]![0]).toMatch(/^\uFEFFid,closed_at,/);
    expect(save.mock.calls[0]![1]).toBe(0);
  });
  it('sanitizes unexpected native errors while preserving expected export failures', async () => {
    save.mockRejectedValueOnce(new Error('Sensitive local path or diagnostic'));
    expect(await invoke('archive:export', query)).toEqual({ ok: false, error: 'ARCHIVE_FAILED' });
    save.mockRejectedValueOnce(new Error('EXPORT_FAILED'));
    expect(await invoke('archive:export', query)).toEqual({ ok: false, error: 'EXPORT_FAILED' });
  });
  it('requires empty requests for readonly singleton/list channels', async () => {
    expect(await invoke('archive:get-sessions', {})).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    expect(await invoke('mistakes:list', { includeSecrets: true })).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
  });
  it('reports missing records as structured failures instead of leaking SQLite errors', async () => {
    expect(await invoke('archive:get', { id: 'unknown' })).toEqual({ ok: false, error: 'TRADE_NOT_FOUND' });
    expect(await invoke('mistakes:delete', { id: 'unknown', expectedUpdatedAt: '2026-01-01T00:00:00.000Z' })).toEqual({ ok: false, error: 'MISTAKE_NOT_FOUND' });
    db.close();
    expect(await invoke('archive:list', query)).toEqual({ ok: false, error: 'ARCHIVE_FAILED' });
  });
});
