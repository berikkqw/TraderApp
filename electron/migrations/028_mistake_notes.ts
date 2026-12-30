import type { Migration } from './index.js';

/** TraderApp 2.4: the trader's own list of mistakes not to repeat, shown on the overview. */
export const migration: Migration = { version: 28, up(db) {
  db.exec(`
    CREATE TABLE mistake_notes (
      id TEXT PRIMARY KEY NOT NULL,
      text TEXT NOT NULL CHECK(length(trim(text)) BETWEEN 1 AND 300),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
} };
