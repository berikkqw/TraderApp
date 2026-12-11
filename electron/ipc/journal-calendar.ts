import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import type { JournalCalendarError, JournalCalendarResult, NewsImportPreview } from '../../shared/journalCalendar.js';
import type { ScreenshotAttachment } from '../../shared/tradePlans.js';
import { createJournalEntry, deleteJournalEntry, getJournalEntry, listJournal, updateJournalEntry } from '../journal.js';
import { getCalendarDay, getCalendarMonth } from '../calendar.js';
import { createNewsEvent, deleteNewsEvent, getNewsEvent, importNewsEvents, listNews, prepareNewsImport, updateNewsEvent } from '../news.js';
import type { ScreenshotStore } from '../screenshots.js';
import { validateUtcOffset } from '../../src/domain/tradeSessions.js';
import { handleIpc } from './handle.js';

const expected: JournalCalendarError[] = ['VALIDATION_ERROR', 'ACCOUNT_NOT_FOUND', 'JOURNAL_NOT_FOUND', 'JOURNAL_CONFLICT', 'NEWS_NOT_FOUND', 'NEWS_CONFLICT', 'DUPLICATE_NEWS', 'ATTACHMENT_INVALID', 'CSV_INVALID', 'CSV_TOO_LARGE', 'IMPORT_EXPIRED', 'STATS_OVERFLOW'];
async function result<T>(operation: () => T | Promise<T>): Promise<JournalCalendarResult<T>> {
  try { return { ok: true, value: await operation() }; }
  catch (error) {
    const code = error instanceof Error ? error.message : '';
    return { ok: false, error: expected.includes(code as JournalCalendarError) ? code as JournalCalendarError : code === 'SCREENSHOT_INVALID' ? 'ATTACHMENT_INVALID' : 'JOURNAL_CALENDAR_FAILED' };
  }
}
function oneField(request: unknown, name: string): unknown {
  if (!request || typeof request !== 'object' || Array.isArray(request) || Object.keys(request).length !== 1 || !Object.hasOwn(request, name)) throw new Error('VALIDATION_ERROR');
  return (request as Record<string, unknown>)[name];
}
export function registerJournalCalendarIpc(db: Database.Database, trusted: (event: IpcMainInvokeEvent) => boolean, images: ScreenshotStore,
  uploadImage: () => Promise<ScreenshotAttachment | null>, pickNewsCsv: () => Promise<string | null>): void {
  const deps = { validateAttachment: images.valid };
  handleIpc('journal:list', trusted, request => result(() => listJournal(db, request)));
  handleIpc('journal:get', trusted, request => result(() => getJournalEntry(db, request)));
  handleIpc('journal:create', trusted, request => result(() => createJournalEntry(db, request, deps)));
  handleIpc('journal:update', trusted, request => result(() => updateJournalEntry(db, request, deps)));
  handleIpc('journal:delete', trusted, request => result(() => deleteJournalEntry(db, request)));
  handleIpc('journal:upload-image', trusted, request => result(() => { if (request !== undefined) throw new Error('VALIDATION_ERROR'); return uploadImage(); }));
  handleIpc('journal:image', trusted, request => result(() => images.read(request)));
  handleIpc('calendar:month', trusted, request => result(() => getCalendarMonth(db, request)));
  handleIpc('calendar:day', trusted, request => result(() => getCalendarDay(db, request)));
  handleIpc('news:list', trusted, request => result(() => listNews(db, request)));
  handleIpc('news:get', trusted, request => result(() => getNewsEvent(db, request)));
  handleIpc('news:create', trusted, request => result(() => createNewsEvent(db, request)));
  handleIpc('news:update', trusted, request => result(() => updateNewsEvent(db, request)));
  handleIpc('news:delete', trusted, request => result(() => deleteNewsEvent(db, request)));
  let pending: { preview: NewsImportPreview; expiresAt: number } | null = null;
  let generation = 0;
  handleIpc('news:import-preview', trusted, request => result(async () => {
    const offset = validateUtcOffset(oneField(request, 'utcOffsetMinutes'));
    const current = ++generation; pending = null;
    const csv = await pickNewsCsv();
    if (current !== generation) throw new Error('IMPORT_EXPIRED');
    if (csv === null) return null;
    const preview = { ...prepareNewsImport(db, csv, offset), token: randomUUID() };
    pending = { preview, expiresAt: Date.now() + 10 * 60_000 };
    return preview;
  }));
  handleIpc('news:import-confirm', trusted, request => result(() => {
    const token = oneField(request, 'token');
    if (typeof token !== 'string' || token.length > 100) throw new Error('VALIDATION_ERROR');
    if (!pending || pending.preview.token !== token || pending.expiresAt <= Date.now()) throw new Error('IMPORT_EXPIRED');
    const preview = pending.preview; pending = null;
    const imported = importNewsEvents(db, preview.events);
    return { created: imported.created, skipped: imported.skipped + preview.duplicates };
  }));
}
