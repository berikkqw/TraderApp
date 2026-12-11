import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from './db.js';
import type { ScreenshotStore } from './screenshots.js';
import { registerJournalCalendarIpc } from './ipc/journal-calendar.js';

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, (event: IpcMainInvokeEvent, request?: unknown) => unknown>() }));
vi.mock('electron', () => ({ ipcMain: { handle: (channel: string, handler: (event: IpcMainInvokeEvent, request?: unknown) => unknown) => handlers.set(channel, handler) } }));
const sender = {} as IpcMainInvokeEvent;
const csv = 'date,time,currency,impact,title\n2026-10-13,15:30,USD,high,Policy rate\n2026-10-13,15:30,usd,HIGH,Policy rate';
let db: Database.Database;
let picker: ReturnType<typeof vi.fn<() => Promise<string | null>>>;
let upload: ReturnType<typeof vi.fn>;
const invoke = (channel: string, request?: unknown) => handlers.get(channel)!(sender, request) as Promise<any>;
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime('2026-10-13T10:00:00.000Z');
  db = openDatabase(':memory:'); handlers.clear(); picker = vi.fn(async () => csv); upload = vi.fn(async () => null);
  const images = { valid: vi.fn(() => false), read: vi.fn(() => { throw new Error('SCREENSHOT_INVALID'); }) } as unknown as ScreenshotStore;
  registerJournalCalendarIpc(db, event => event === sender, images, upload, picker);
});
afterEach(() => { db.close(); vi.useRealTimers(); });

describe('journal/calendar native IPC boundary', () => {
  it('blocks untrusted senders before dialogs and database writes', () => {
    for (const handler of handlers.values()) expect(() => handler({} as IpcMainInvokeEvent)).toThrow('Untrusted IPC sender');
    expect(picker).not.toHaveBeenCalled(); expect(upload).not.toHaveBeenCalled();
  });
  it('rejects renderer paths/content and invalid timezone before opening the picker', async () => {
    for (const payload of [{ filePath: 'C:\\private.csv', utcOffsetMinutes: 0 }, { csv, utcOffsetMinutes: 0 }, { utcOffsetMinutes: 900 }]) {
      expect(await invoke('news:import-preview', payload)).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    }
    expect(await invoke('journal:upload-image', { filePath: 'C:\\private.png' })).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    expect(picker).not.toHaveBeenCalled(); expect(upload).not.toHaveBeenCalled();
  });
  it('only inserts on confirmation, counts duplicates and consumes its token once', async () => {
    const preview = await invoke('news:import-preview', { utcOffsetMinutes: 300 });
    expect(preview).toMatchObject({ ok: true, value: { totalRows: 2, duplicates: 1, events: [{ scheduledAt: '2026-10-13T10:30:00.000Z' }] } });
    expect(db.prepare('SELECT count(*) AS n FROM news_events').get()).toEqual({ n: 0 });
    const request = { token: preview.value.token };
    expect(await invoke('news:import-confirm', request)).toEqual({ ok: true, value: { created: 1, skipped: 1 } });
    expect(await invoke('news:import-confirm', request)).toEqual({ ok: false, error: 'IMPORT_EXPIRED' });
    const repeated = await invoke('news:import-preview', { utcOffsetMinutes: 300 });
    expect(repeated.value).toMatchObject({ events: [], duplicates: 2, totalRows: 2 });
  });
  it('expires previews and rejects arbitrary event payloads at confirm', async () => {
    const preview = await invoke('news:import-preview', { utcOffsetMinutes: 0 });
    expect(await invoke('news:import-confirm', { token: preview.value.token, events: [] })).toEqual({ ok: false, error: 'VALIDATION_ERROR' });
    vi.advanceTimersByTime(600_000);
    expect(await invoke('news:import-confirm', { token: preview.value.token })).toEqual({ ok: false, error: 'IMPORT_EXPIRED' });
    expect(db.prepare('SELECT count(*) AS n FROM news_events').get()).toEqual({ n: 0 });
  });
  it('invalidates the previous preview when the next native selection is cancelled', async () => {
    const preview = await invoke('news:import-preview', { utcOffsetMinutes: 0 }); picker.mockResolvedValueOnce(null);
    expect(await invoke('news:import-preview', { utcOffsetMinutes: 0 })).toEqual({ ok: true, value: null });
    expect(await invoke('news:import-confirm', { token: preview.value.token })).toEqual({ ok: false, error: 'IMPORT_EXPIRED' });
  });
  it('cannot let a slower native picker overwrite a newer preview', async () => {
    let release!: (csv: string) => void;
    picker.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const first = invoke('news:import-preview', { utcOffsetMinutes: 0 });
    const latest = await invoke('news:import-preview', { utcOffsetMinutes: 0 }); release(csv);
    expect(await first).toEqual({ ok: false, error: 'IMPORT_EXPIRED' });
    expect(await invoke('news:import-confirm', { token: latest.value.token })).toMatchObject({ ok: true });
  });
  it('sanitizes native file errors and reports image failures without exposing paths', async () => {
    picker.mockRejectedValueOnce(new Error('Private filesystem diagnostic'));
    expect(await invoke('news:import-preview', { utcOffsetMinutes: 0 })).toEqual({ ok: false, error: 'JOURNAL_CALENDAR_FAILED' });
    expect(await invoke('journal:image', { id: '../secrets.png' })).toEqual({ ok: false, error: 'ATTACHMENT_INVALID' });
  });
  it('does not commit the valid prefix of a malformed CSV', async () => {
    picker.mockResolvedValueOnce(`${csv}\n2026-02-30,10:00,USD,high,Invalid date`);
    expect(await invoke('news:import-preview', { utcOffsetMinutes: 0 })).toEqual({ ok: false, error: 'CSV_INVALID' });
    expect(db.prepare('SELECT count(*) AS n FROM news_events').get()).toEqual({ n: 0 });
  });
});
