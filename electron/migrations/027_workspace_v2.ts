import type { Migration } from './index.js';

/** TraderApp 2.0: text day plans, user strategy cards with video, journal screenshot cards. */
export const migration: Migration = { version: 27, up(db) {
  db.exec(`
    CREATE TABLE day_notes (
      date TEXT PRIMARY KEY NOT NULL CHECK(date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
      text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 20000),
      updated_at TEXT NOT NULL
    );
    CREATE TABLE strategy_cards (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
      body TEXT NOT NULL DEFAULT '' CHECK(length(body) <= 50000),
      video TEXT CHECK(video IS NULL OR length(video) <= 80),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE journal_shots (
      id TEXT PRIMARY KEY NOT NULL,
      date TEXT NOT NULL CHECK(date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
      image_id TEXT NOT NULL,
      symbol TEXT NOT NULL DEFAULT '' CHECK(length(symbol) <= 40),
      side TEXT CHECK(side IS NULL OR side IN ('buy','sell')),
      entry TEXT NOT NULL DEFAULT '' CHECK(length(entry) <= 40),
      stop TEXT NOT NULL DEFAULT '' CHECK(length(stop) <= 40),
      target TEXT NOT NULL DEFAULT '' CHECK(length(target) <= 40),
      result TEXT NOT NULL DEFAULT '' CHECK(length(result) <= 80),
      reason TEXT NOT NULL DEFAULT '' CHECK(length(reason) <= 5000),
      created_at TEXT NOT NULL
    );
    CREATE INDEX journal_shots_date ON journal_shots(date, created_at);
  `);
} };
