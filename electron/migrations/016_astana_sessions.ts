import type Database from 'better-sqlite3';
import type { Migration } from './index.js';

/** Default session clock for Kazakhstan users: Astana (UTC+05:00). */
export const migration: Migration = {
  version: 16,
  up(db: Database.Database) {
    const row = db.prepare("SELECT value FROM settings WHERE key='archive_sessions'").get() as { value: string } | undefined;
    if (!row) return;
    try {
      const current = JSON.parse(row.value) as { utcOffsetMinutes?: number };
      if (current.utcOffsetMinutes !== 0) return;
      db.prepare("UPDATE settings SET value=? WHERE key='archive_sessions'").run(JSON.stringify({ utcOffsetMinutes: 300, asia: { enabled: true, startMinute: 300, endMinute: 840 }, london: { enabled: true, startMinute: 780, endMinute: 1320 }, newYork: { enabled: true, startMinute: 1080, endMinute: 180 } }));
    } catch { /* Invalid settings are handled by the normal settings validator. */ }
  },
};
