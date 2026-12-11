import type { Migration } from './index.js';
export const migration: Migration = { version:23, up(db) {
  db.exec(`CREATE TABLE telegram_config (
    id INTEGER PRIMARY KEY CHECK(id=1), encrypted_token BLOB, enabled INTEGER NOT NULL DEFAULT 0,
    chat TEXT NOT NULL DEFAULT '', chat_id TEXT NOT NULL DEFAULT '', bot_id TEXT NOT NULL DEFAULT '',
    bot_username TEXT NOT NULL DEFAULT '', channel_title TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'kk', generation INTEGER NOT NULL DEFAULT 0,
    last_sent_at INTEGER, last_error TEXT, blocked_until INTEGER NOT NULL DEFAULT 0);
    INSERT INTO telegram_config(id) VALUES(1);
    CREATE TABLE telegram_deliveries (
      id TEXT PRIMARY KEY, generation INTEGER NOT NULL, body TEXT NOT NULL,
      expires_at INTEGER NOT NULL, next_attempt INTEGER NOT NULL, state TEXT NOT NULL,
      message_id INTEGER, created_at INTEGER NOT NULL);
    CREATE INDEX idx_telegram_pending ON telegram_deliveries(state,next_attempt);`);
} };
