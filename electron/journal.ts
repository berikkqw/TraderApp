import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { JournalEntry, JournalInput, JournalSnapshot } from '../shared/journalCalendar.js';
import { date, integer, nextRevision, record, revision, text } from './journal-calendar-validation.js';

const inputKeys = ['date', 'mood', 'marketNotes', 'wentWell', 'wentWrong', 'lessons', 'tags', 'attachmentIds'];
const select = `SELECT id,entry_date AS date,mood_rating AS mood,title AS legacyTitle,market_notes AS marketNotes,
  went_well AS wentWell,went_wrong AS wentWrong,lessons,tags_json AS tagsJson,attachment_ids_json AS attachmentIdsJson,
  created_at AS createdAt,updated_at AS updatedAt FROM journal_entries`;
interface StoredEntry extends Omit<JournalEntry, 'tags' | 'attachmentIds'> { tagsJson: string; attachmentIdsJson: string }
export interface JournalDependencies { validateAttachment?: (id: string) => boolean }
function decode(row: StoredEntry): JournalEntry {
  const { tagsJson, attachmentIdsJson, ...entry } = row;
  return { ...entry, tags: JSON.parse(tagsJson), attachmentIds: JSON.parse(attachmentIdsJson) };
}
const canonical = (value: string) => value.normalize('NFKC').toLocaleLowerCase();
function input(row: Record<string, unknown>, dependencies: JournalDependencies): JournalInput {
  if (!Array.isArray(row.tags) || row.tags.length > 20 || !Array.isArray(row.attachmentIds) || row.attachmentIds.length > 10) throw new Error('VALIDATION_ERROR');
  const tags = Array.from(row.tags, value => text(value, 40));
  if (new Set(tags.map(canonical)).size !== tags.length) throw new Error('VALIDATION_ERROR');
  const attachmentIds = Array.from(row.attachmentIds, value => {
    if (typeof value !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.png$/.test(value)
      || !dependencies.validateAttachment?.(value)) throw new Error('ATTACHMENT_INVALID');
    return value;
  });
  if (new Set(attachmentIds).size !== attachmentIds.length) throw new Error('VALIDATION_ERROR');
  return { date: date(row.date), mood: integer(row.mood, 1, 5), marketNotes: text(row.marketNotes, 10_000, false, true),
    wentWell: text(row.wentWell, 10_000, false, true), wentWrong: text(row.wentWrong, 10_000, false, true),
    lessons: text(row.lessons, 10_000, false, true), tags, attachmentIds };
}
function entry(db: Database.Database, id: string): JournalEntry {
  const row = db.prepare(`${select} WHERE id=?`).get(id) as StoredEntry | undefined;
  if (!row) throw new Error('JOURNAL_NOT_FOUND');
  return decode(row);
}
export function getJournalEntry(db: Database.Database, request: unknown): JournalEntry {
  return entry(db, text(record(request, ['id']).id));
}
/** Searches Unicode text literally, so SQL wildcard characters never widen a query. */
export function listJournal(db: Database.Database, request: unknown): JournalSnapshot {
  const row = record(request, ['search', 'dateFrom', 'dateTo', 'tag', 'page', 'pageSize']);
  const search = canonical(text(row.search, 300, false)), tag = row.tag === null ? null : canonical(text(row.tag, 40));
  const from = row.dateFrom === null ? null : date(row.dateFrom), to = row.dateTo === null ? null : date(row.dateTo);
  const requestedPage = integer(row.page, 1, 1_000_000), pageSize = integer(row.pageSize, 1, 100);
  if (from !== null && to !== null && from > to) throw new Error('VALIDATION_ERROR');
  return db.transaction(() => {
    const all = (db.prepare(`${select} ORDER BY entry_date DESC,created_at DESC,id`).all() as StoredEntry[]).map(decode);
    const rows = all.filter(item => (from === null || item.date >= from) && (to === null || item.date <= to)
      && (tag === null || item.tags.some(itemTag => canonical(itemTag) === tag))
      && (!search || [item.legacyTitle, item.marketNotes, item.wentWell, item.wentWrong, item.lessons, ...item.tags].some(value => canonical(value).includes(search))));
    const tagNames = new Map<string, string>();
    for (const item of all) for (const name of item.tags) if (!tagNames.has(canonical(name))) tagNames.set(canonical(name), name);
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(rows.length / pageSize)));
    return { entries: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize,
      tags: [...tagNames.values()].sort((a, b) => a.localeCompare(b)) };
  })();
}
export function createJournalEntry(db: Database.Database, request: unknown, dependencies: JournalDependencies = {}): JournalEntry {
  const value = input(record(request, inputKeys), dependencies), id = randomUUID(), at = new Date().toISOString();
  return db.transaction(() => {
    db.prepare(`INSERT INTO journal_entries(id,entry_date,mood_rating,market_notes,went_well,went_wrong,lessons,tags_json,attachment_ids_json,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, value.date, value.mood, value.marketNotes, value.wentWell, value.wentWrong, value.lessons,
      JSON.stringify(value.tags), JSON.stringify(value.attachmentIds), at, at);
    return entry(db, id);
  })();
}
export function updateJournalEntry(db: Database.Database, request: unknown, dependencies: JournalDependencies = {}): JournalEntry {
  const row = record(request, [...inputKeys, 'id', 'expectedUpdatedAt']), id = text(row.id), expected = revision(row.expectedUpdatedAt);
  const value = input(row, dependencies);
  return db.transaction(() => {
    const previous = entry(db, id);
    if (previous.updatedAt !== expected) throw new Error('JOURNAL_CONFLICT');
    db.prepare(`UPDATE journal_entries SET entry_date=?,mood_rating=?,market_notes=?,went_well=?,went_wrong=?,lessons=?,tags_json=?,attachment_ids_json=?,updated_at=? WHERE id=?`)
      .run(value.date, value.mood, value.marketNotes, value.wentWell, value.wentWrong, value.lessons, JSON.stringify(value.tags), JSON.stringify(value.attachmentIds), nextRevision(previous.updatedAt), id);
    return entry(db, id);
  })();
}
export function deleteJournalEntry(db: Database.Database, request: unknown): { id: string } {
  const row = record(request, ['id', 'expectedUpdatedAt']), id = text(row.id), expected = revision(row.expectedUpdatedAt);
  return db.transaction(() => {
    if (entry(db, id).updatedAt !== expected) throw new Error('JOURNAL_CONFLICT');
    db.prepare('DELETE FROM journal_entries WHERE id=?').run(id);
    return { id };
  })();
}
