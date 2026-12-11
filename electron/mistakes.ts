import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { MistakeDefinition } from '../shared/archive.js';

function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION_ERROR');
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))) throw new Error('VALIDATION_ERROR');
  return row;
}
function text(value: unknown): string {
  if (typeof value !== 'string' || value.length > 100 || !value.trim() || /[\0\r\n]/.test(value)) throw new Error('VALIDATION_ERROR');
  return value.trim();
}
function revision(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) throw new Error('VALIDATION_ERROR');
  return value;
}
function nextRevision(previous: string): string { return new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString(); }
const select = `SELECT m.id,m.code,m.name_ru AS nameRu,m.name_kk AS nameKk,m.is_default AS isDefault,
  m.retired_at AS retiredAt,m.updated_at AS updatedAt,(SELECT count(*) FROM trade_mistakes tm WHERE tm.mistake_id=m.id) AS usageCount FROM mistakes m`;
function normalize(row: MistakeDefinition): MistakeDefinition { return { ...row, isDefault: Boolean(row.isDefault) }; }
function getMistake(db: Database.Database, id: string): MistakeDefinition {
  const row = db.prepare(`${select} WHERE m.id=?`).get(id) as MistakeDefinition | undefined;
  if (!row) throw new Error('MISTAKE_NOT_FOUND');
  return normalize(row);
}
export function listMistakes(db: Database.Database, request: unknown = undefined): MistakeDefinition[] {
  if (request !== undefined) throw new Error('VALIDATION_ERROR');
  return (db.prepare(`${select} ORDER BY m.retired_at IS NOT NULL,m.is_default DESC,m.code`).all() as MistakeDefinition[]).map(normalize);
}
function checkDuplicate(db: Database.Database, nameRu: string, nameKk: string, ownId?: string) {
  const canonical = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase();
  if (listMistakes(db).some(item => item.id !== ownId && (canonical(item.nameRu) === canonical(nameRu) || canonical(item.nameKk) === canonical(nameKk)))) throw new Error('DUPLICATE_MISTAKE');
}
export function createMistake(db: Database.Database, request: unknown): MistakeDefinition {
  const row = record(request, ['nameRu', 'nameKk']), nameRu = text(row.nameRu), nameKk = text(row.nameKk);
  return db.transaction(() => {
    checkDuplicate(db, nameRu, nameKk);
    const id = randomUUID(), at = new Date().toISOString();
    db.prepare('INSERT INTO mistakes(id,code,name_ru,name_kk,is_default,created_at,updated_at) VALUES (?,?,?,?,0,?,?)').run(id, `custom_${id}`, nameRu, nameKk, at, at);
    return getMistake(db, id);
  })();
}
export function updateMistake(db: Database.Database, request: unknown): MistakeDefinition {
  const row = record(request, ['id', 'expectedUpdatedAt', 'nameRu', 'nameKk']);
  const id = text(row.id), expected = revision(row.expectedUpdatedAt), nameRu = text(row.nameRu), nameKk = text(row.nameKk);
  return db.transaction(() => {
    const previous = getMistake(db, id);
    if (previous.updatedAt !== expected) throw new Error('MISTAKE_CONFLICT');
    if (previous.retiredAt !== null) throw new Error('MISTAKE_RETIRED');
    checkDuplicate(db, nameRu, nameKk, id);
    db.prepare('UPDATE mistakes SET name_ru=?,name_kk=?,updated_at=? WHERE id=?').run(nameRu, nameKk, nextRevision(previous.updatedAt), id);
    return getMistake(db, id);
  })();
}
/** Keep every definition identity, including unused retired defaults, for stable historical exports. */
export function deleteMistake(db: Database.Database, request: unknown): { id: string } {
  const row = record(request, ['id', 'expectedUpdatedAt']), id = text(row.id), expected = revision(row.expectedUpdatedAt);
  return db.transaction(() => {
    const previous = getMistake(db, id);
    if (previous.updatedAt !== expected) throw new Error('MISTAKE_CONFLICT');
    if (previous.retiredAt !== null) throw new Error('MISTAKE_RETIRED');
    const at = nextRevision(previous.updatedAt);
    db.prepare('UPDATE mistakes SET retired_at=?,updated_at=? WHERE id=?').run(at, at, id);
    return { id };
  })();
}
/** Retired tags may be retained, but cannot be newly assigned by any review workflow. */
export function validateTradeMistakeIds(db: Database.Database, tradeId: string, value: unknown): void {
  if (!Array.isArray(value) || value.length > 100) throw new Error('VALIDATION_ERROR');
  const ids = Array.from(value, text);
  if (ids.some((id, index) => id !== value[index]) || new Set(ids).size !== ids.length) throw new Error('VALIDATION_ERROR');
  if (!db.prepare('SELECT 1 FROM trades WHERE id=?').get(tradeId)) throw new Error('TRADE_NOT_FOUND');
  const attached = new Set((db.prepare('SELECT mistake_id FROM trade_mistakes WHERE trade_id=?').all(tradeId) as { mistake_id: string }[]).map(row => row.mistake_id));
  for (const id of ids) {
    const row = db.prepare('SELECT retired_at FROM mistakes WHERE id=?').get(id) as { retired_at: string | null } | undefined;
    if (!row) throw new Error('MISTAKE_NOT_FOUND');
    if (row.retired_at !== null && !attached.has(id)) throw new Error('MISTAKE_RETIRED');
  }
}
