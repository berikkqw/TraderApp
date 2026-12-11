import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { NewsEvent, NewsImportPreview, NewsImportResult, NewsSnapshot, NormalizedNewsInput } from '../shared/journalCalendar.js';
import { newsDedupeKey, parseNewsCsv, validateNewsInput, validateNormalizedNewsInput } from '../src/domain/newsCsv.js';
import { calendarDateAt, validateCalendarDate } from '../src/domain/calendar.js';
import { getSessionSettings } from './session-settings.js';
import { nextRevision, record, revision, text } from './journal-calendar-validation.js';

const inputKeys = ['date', 'time', 'utcOffsetMinutes', 'currency', 'impact', 'title'];
const select = 'SELECT id,scheduled_at AS scheduledAt,currency,impact,title,created_at AS createdAt,updated_at AS updatedAt FROM news_events';
function getEvent(db: Database.Database, id: string): NewsEvent {
  const event = db.prepare(`${select} WHERE id=?`).get(id) as NewsEvent | undefined;
  if (!event) throw new Error('NEWS_NOT_FOUND');
  return event;
}
export function getNewsEvent(db: Database.Database, request: unknown): NewsEvent {
  return getEvent(db, text(record(request, ['id']).id));
}
function assertUnique(db: Database.Database, value: NormalizedNewsInput, ownId?: string): void {
  const duplicate = db.prepare('SELECT id FROM news_events WHERE dedupe_key=?').get(newsDedupeKey(value)) as { id: string } | undefined;
  if (duplicate && duplicate.id !== ownId) throw new Error('DUPLICATE_NEWS');
}
function insert(db: Database.Database, value: NormalizedNewsInput): NewsEvent {
  const id = randomUUID(), at = new Date().toISOString();
  db.prepare(`INSERT INTO news_events(id,scheduled_at,currency,impact,title,dedupe_key,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(id, value.scheduledAt, value.currency, value.impact, value.title, newsDedupeKey(value), at, at);
  return getEvent(db, id);
}
export function listNews(db: Database.Database, request: unknown): NewsSnapshot {
  const row = record(request, ['dateFrom', 'dateTo']), from = validateCalendarDate(row.dateFrom), to = validateCalendarDate(row.dateTo);
  if (from > to) throw new Error('VALIDATION_ERROR');
  const { utcOffsetMinutes } = getSessionSettings(db);
  const events = (db.prepare(`${select} ORDER BY scheduled_at,id`).all() as NewsEvent[])
    .filter(event => { const day = calendarDateAt(event.scheduledAt, utcOffsetMinutes); return day >= from && day <= to; });
  return { events, utcOffsetMinutes };
}
export function createNewsEvent(db: Database.Database, request: unknown): NewsEvent {
  const value = validateNewsInput(record(request, inputKeys));
  return db.transaction(() => { assertUnique(db, value); return insert(db, value); })();
}
export function updateNewsEvent(db: Database.Database, request: unknown): NewsEvent {
  const row = record(request, [...inputKeys, 'id', 'expectedUpdatedAt']), id = text(row.id), expected = revision(row.expectedUpdatedAt);
  const { id: _id, expectedUpdatedAt: _expected, ...fields } = row;
  const value = validateNewsInput(fields);
  return db.transaction(() => {
    const previous = getEvent(db, id);
    if (previous.updatedAt !== expected) throw new Error('NEWS_CONFLICT');
    assertUnique(db, value, id);
    db.prepare('UPDATE news_events SET scheduled_at=?,currency=?,impact=?,title=?,dedupe_key=?,updated_at=? WHERE id=?')
      .run(value.scheduledAt, value.currency, value.impact, value.title, newsDedupeKey(value), nextRevision(previous.updatedAt), id);
    return getEvent(db, id);
  })();
}
/** Keep the trader's notes when removing an event; no stale event IDs remain in saved plans. */
export function deleteNewsEvent(db: Database.Database, request: unknown): { id: string } {
  const row = record(request, ['id', 'expectedUpdatedAt']), id = text(row.id), expected = revision(row.expectedUpdatedAt);
  return db.transaction(() => {
    if (getEvent(db, id).updatedAt !== expected) throw new Error('NEWS_CONFLICT');
    const plans = db.prepare('SELECT id,structured_json,updated_at FROM daily_plans').all() as { id: string; structured_json: string; updated_at: string }[];
    const savePlan = db.prepare('UPDATE daily_plans SET structured_json=?,updated_at=? WHERE id=?');
    for (const plan of plans) {
      const content = JSON.parse(plan.structured_json) as { news?: { text: string; eventId: string | null }[] };
      if (!Array.isArray(content.news) || !content.news.some(event => event.eventId === id)) continue;
      content.news = content.news.map(event => event.eventId === id ? { ...event, eventId: null } : event);
      savePlan.run(JSON.stringify(content), nextRevision(plan.updated_at), plan.id);
    }
    db.prepare('DELETE FROM news_events WHERE id=?').run(id);
    return { id };
  })();
}
/** The caller keeps this preview in main memory and presents a one-use confirmation token. */
export function prepareNewsImport(db: Database.Database, csv: string, utcOffsetMinutes: number): Omit<NewsImportPreview, 'token'> {
  const rows = parseNewsCsv(csv, utcOffsetMinutes), known = new Set((db.prepare('SELECT dedupe_key FROM news_events').all() as { dedupe_key: string }[]).map(row => row.dedupe_key));
  const events: NormalizedNewsInput[] = [];
  for (const row of rows) {
    const key = newsDedupeKey(row);
    if (known.has(key)) continue;
    known.add(key); events.push(row);
  }
  return { events, duplicates: rows.length - events.length, totalRows: rows.length };
}
export function importNewsEvents(db: Database.Database, request: readonly NormalizedNewsInput[]): NewsImportResult {
  if (!Array.isArray(request) || request.length > 1000) throw new Error('VALIDATION_ERROR');
  const values = Array.from(request, value => validateNormalizedNewsInput(value));
  return db.transaction(() => {
    let created = 0;
    for (const value of values) {
      if (db.prepare('SELECT 1 FROM news_events WHERE dedupe_key=?').get(newsDedupeKey(value))) continue;
      insert(db, value); created += 1;
    }
    return { created, skipped: values.length - created };
  })();
}
