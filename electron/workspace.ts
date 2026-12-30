import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { DayNote, JournalShot, JournalShotInput, MistakeNote, StrategyCard, StrategyCardInput } from '../shared/workspace.js';

function fail(code = 'VALIDATION_ERROR'): never { throw new Error(code); }
function record(value: unknown, allowed: string[], required: string[] = allowed): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail();
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some(key => !allowed.includes(key)) || required.some(key => !Object.hasOwn(row, key))) fail();
  return row;
}
// eslint-disable-next-line no-control-regex -- Stored text must not contain NUL or other C0 controls except tab/newlines.
const controls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
function text(value: unknown, max: number, min = 0): string {
  if (typeof value !== 'string' || value.length > max || controls.test(value)) fail();
  if (value.trim().length < min) fail();
  return value;
}
function date(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail();
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) fail();
  return value;
}
function month(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) fail();
  return value;
}
const id = (value: unknown) => (typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value) ? value : fail());
export const videoFile = (value: unknown) => (typeof value === 'string' && /^[0-9a-f-]{36}\.(mp4|webm|m4v|mov)$/.test(value) ? value : fail('VIDEO_INVALID'));

// ---------- Day plans ----------
export function listDayNotes(db: Database.Database, request: unknown): DayNote[] {
  const m = month(record(request, ['month']).month);
  return db.prepare("SELECT date, text, updated_at AS updatedAt FROM day_notes WHERE date LIKE ? ORDER BY date").all(`${m}-%`) as DayNote[];
}
export function saveDayNote(db: Database.Database, request: unknown): DayNote | null {
  const row = record(request, ['date', 'text']);
  const day = date(row.date), body = text(row.text, 20000);
  if (!body.trim()) { db.prepare('DELETE FROM day_notes WHERE date=?').run(day); return null; }
  const at = new Date().toISOString();
  db.prepare('INSERT INTO day_notes(date,text,updated_at) VALUES(?,?,?) ON CONFLICT(date) DO UPDATE SET text=excluded.text, updated_at=excluded.updated_at').run(day, body, at);
  return { date: day, text: body, updatedAt: at };
}

// ---------- Strategy cards ----------
const cardSelect = 'SELECT id, title, body, video, created_at AS createdAt, updated_at AS updatedAt FROM strategy_cards';
export function listStrategyCards(db: Database.Database): StrategyCard[] {
  return db.prepare(`${cardSelect} ORDER BY updated_at DESC, id`).all() as StrategyCard[];
}
/** Returns the saved card and a replaced video file name that the caller may remove. */
export function saveStrategyCard(db: Database.Database, request: unknown, videoExists: (file: string) => boolean): { card: StrategyCard; replacedVideo: string | null } {
  const row = record(request, ['id', 'title', 'body', 'video'], ['title', 'body', 'video']) as unknown as StrategyCardInput;
  const title = text(row.title, 120, 1).trim(), body = text(row.body, 50000);
  const video = row.video === null ? null : videoFile(row.video);
  if (video && !videoExists(video)) fail('VIDEO_INVALID');
  const at = new Date().toISOString();
  return db.transaction(() => {
    if (row.id !== undefined) {
      const existing = db.prepare('SELECT video FROM strategy_cards WHERE id=?').get(id(row.id)) as { video: string | null } | undefined;
      if (!existing) fail('NOT_FOUND');
      db.prepare('UPDATE strategy_cards SET title=?, body=?, video=?, updated_at=? WHERE id=?').run(title, body, video, at, row.id);
      return { card: db.prepare(`${cardSelect} WHERE id=?`).get(row.id) as StrategyCard, replacedVideo: existing.video && existing.video !== video ? existing.video : null };
    }
    const newId = randomUUID();
    db.prepare('INSERT INTO strategy_cards(id,title,body,video,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(newId, title, body, video, at, at);
    return { card: db.prepare(`${cardSelect} WHERE id=?`).get(newId) as StrategyCard, replacedVideo: null };
  })();
}
export function deleteStrategyCard(db: Database.Database, request: unknown): { id: string; video: string | null } {
  const cardId = id(record(request, ['id']).id);
  const existing = db.prepare('SELECT video FROM strategy_cards WHERE id=?').get(cardId) as { video: string | null } | undefined;
  if (!existing) fail('NOT_FOUND');
  db.prepare('DELETE FROM strategy_cards WHERE id=?').run(cardId);
  return { id: cardId, video: existing.video };
}

// ---------- Journal screenshot cards ----------
const shotSelect = 'SELECT id, date, image_id AS imageId, symbol, side, entry, stop, target, result, reason, created_at AS createdAt FROM journal_shots';
export function listJournalShots(db: Database.Database, request: unknown): JournalShot[] {
  const m = month(record(request, ['month']).month);
  return db.prepare(`${shotSelect} WHERE date LIKE ? ORDER BY date, created_at, id`).all(`${m}-%`) as JournalShot[];
}
export function saveJournalShot(db: Database.Database, request: unknown, imageValid: (id: string) => boolean): JournalShot {
  const row = record(request, ['id', 'date', 'imageId', 'symbol', 'side', 'entry', 'stop', 'target', 'result', 'reason'],
    ['date', 'imageId', 'symbol', 'side', 'entry', 'stop', 'target', 'result', 'reason']) as unknown as JournalShotInput;
  const day = date(row.date);
  if (typeof row.imageId !== 'string' || !imageValid(row.imageId)) fail('ATTACHMENT_INVALID');
  if (row.side !== null && row.side !== 'buy' && row.side !== 'sell') fail();
  const values = [text(row.symbol, 40).trim().toUpperCase(), row.side, text(row.entry, 40).trim(), text(row.stop, 40).trim(), text(row.target, 40).trim(), text(row.result, 80).trim(), text(row.reason, 5000)];
  if (row.id !== undefined) {
    const changed = db.prepare('UPDATE journal_shots SET date=?, image_id=?, symbol=?, side=?, entry=?, stop=?, target=?, result=?, reason=? WHERE id=?').run(day, row.imageId, ...values, id(row.id));
    if (changed.changes !== 1) fail('NOT_FOUND');
    return db.prepare(`${shotSelect} WHERE id=?`).get(row.id) as JournalShot;
  }
  const newId = randomUUID();
  db.prepare('INSERT INTO journal_shots(id,date,image_id,symbol,side,entry,stop,target,result,reason,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(newId, day, row.imageId, ...values, new Date().toISOString());
  return db.prepare(`${shotSelect} WHERE id=?`).get(newId) as JournalShot;
}
export function deleteJournalShot(db: Database.Database, request: unknown): { id: string } {
  const shotId = id(record(request, ['id']).id);
  if (db.prepare('DELETE FROM journal_shots WHERE id=?').run(shotId).changes !== 1) fail('NOT_FOUND');
  return { id: shotId };
}

// ---------- Mistakes not to repeat ----------
const mistakeSelect = 'SELECT id, text, created_at AS createdAt, updated_at AS updatedAt FROM mistake_notes';
export function listMistakeNotes(db: Database.Database): MistakeNote[] {
  return db.prepare(`${mistakeSelect} ORDER BY created_at, id`).all() as MistakeNote[];
}
export function saveMistakeNote(db: Database.Database, request: unknown): MistakeNote {
  const row = record(request, ['id', 'text'], ['text']);
  const body = text(row.text, 300, 1).trim(), at = new Date().toISOString();
  if (row.id !== undefined) {
    const noteId = id(row.id);
    if (db.prepare('UPDATE mistake_notes SET text=?, updated_at=? WHERE id=?').run(body, at, noteId).changes !== 1) fail('NOT_FOUND');
    return db.prepare(`${mistakeSelect} WHERE id=?`).get(noteId) as MistakeNote;
  }
  if ((db.prepare('SELECT COUNT(*) AS n FROM mistake_notes').get() as { n: number }).n >= 50) fail();
  const newId = randomUUID();
  db.prepare('INSERT INTO mistake_notes(id,text,created_at,updated_at) VALUES(?,?,?,?)').run(newId, body, at, at);
  return db.prepare(`${mistakeSelect} WHERE id=?`).get(newId) as MistakeNote;
}
export function deleteMistakeNote(db: Database.Database, request: unknown): { id: string } {
  const noteId = id(record(request, ['id']).id);
  if (db.prepare('DELETE FROM mistake_notes WHERE id=?').run(noteId).changes !== 1) fail('NOT_FOUND');
  return { id: noteId };
}
