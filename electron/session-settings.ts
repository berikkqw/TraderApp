import type Database from 'better-sqlite3';
import type { SessionSettings } from '../shared/archive.js';
import { validateSessionSettings } from '../src/domain/tradeSessions.js';

export function getSessionSettings(db: Database.Database, request: unknown = undefined): SessionSettings {
  if (request !== undefined) throw new Error('VALIDATION_ERROR');
  const row = db.prepare("SELECT value FROM settings WHERE key='archive_sessions'").get() as { value: string } | undefined;
  if (!row) throw new Error('ARCHIVE_FAILED');
  return validateSessionSettings(JSON.parse(row.value));
}

export function setSessionSettings(db: Database.Database, request: unknown): SessionSettings {
  const settings = validateSessionSettings(request);
  const result = db.prepare("UPDATE settings SET value=? WHERE key='archive_sessions'").run(JSON.stringify(settings));
  if (result.changes !== 1) throw new Error('ARCHIVE_FAILED');
  return settings;
}
