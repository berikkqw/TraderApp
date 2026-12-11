import type { Migration } from './index.js';
export const migration: Migration = {
  version: 17,
  up(db) {
    db.exec(`
      CREATE TABLE assistant_config (
        id INTEGER PRIMARY KEY CHECK(id=1),
        preferences TEXT NOT NULL,
        encrypted_key BLOB,
        last_daily_attempt TEXT
      );
      INSERT INTO assistant_config(id,preferences) VALUES(1,'{"provider":"none","model":"","dailyBriefing":false,"dailyHour":9}');
      CREATE TABLE assistant_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        role TEXT NOT NULL CHECK(role IN ('user','assistant')),
        content TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        contextAt TEXT
      );
    `);
  },
};
