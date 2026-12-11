import type { Migration } from './index.js';
export const migration: Migration = { version: 14, up(db) {
  db.exec(`CREATE TABLE market_quote_cache (id TEXT PRIMARY KEY, payload_json TEXT NOT NULL CHECK(json_valid(payload_json)));
    CREATE TABLE market_price_observations (id TEXT NOT NULL, time INTEGER NOT NULL, value REAL NOT NULL, PRIMARY KEY(id,time));`);
} };
