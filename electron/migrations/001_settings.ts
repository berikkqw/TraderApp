import type Database from 'better-sqlite3';
import type { Migration } from './index.js';

export const migration = {
  version: 1,
  up(db: Database.Database) {
    db.exec(`CREATE TABLE settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );`);
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('language', 'ru');
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('theme', 'dark');
  },
} satisfies Migration;
