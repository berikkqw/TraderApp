import type { Migration } from './index.js';
export const migration: Migration = {
  version: 19,
  up(db) {
    db.exec(`CREATE TABLE signal_archive (
      id TEXT PRIMARY KEY, provider TEXT NOT NULL, symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL, confirmation TEXT NOT NULL, event_time INTEGER NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('zone','sweep','entry')), direction TEXT NOT NULL CHECK(direction IN ('buy','sell')),
      event_json TEXT NOT NULL, recorded_at TEXT NOT NULL);
      CREATE INDEX signal_archive_time ON signal_archive(event_time DESC,id);
      CREATE TABLE calendar_notes(id TEXT PRIMARY KEY, date TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE INDEX calendar_notes_date ON calendar_notes(date);
      CREATE TABLE assistant_drafts(id TEXT PRIMARY KEY, action TEXT NOT NULL, preview TEXT NOT NULL, created_at TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('pending','done','cancelled')), receipt TEXT);
      CREATE INDEX assistant_drafts_state ON assistant_drafts(state);`);
  },
};
