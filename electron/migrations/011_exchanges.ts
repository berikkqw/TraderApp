import type { Migration } from './index.js';

/** Exchange fills intentionally do not share the closed-trade/P&L ledger. */
export const migration: Migration = {
  version: 11,
  up(db) {
    db.exec(`
      CREATE TABLE exchange_connections (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
        provider TEXT NOT NULL CHECK(provider IN ('binance','bybit')),
        region TEXT NOT NULL CHECK(region IN ('global','kazakhstan')),
        identity_hash TEXT NOT NULL UNIQUE,
        credentials BLOB,
        symbols_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(symbols_json)),
        categories_json TEXT NOT NULL DEFAULT '["spot"]' CHECK(json_valid(categories_json)),
        history_days INTEGER NOT NULL CHECK(history_days BETWEEN 1 AND 90),
        snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
        sync_status TEXT NOT NULL CHECK(sync_status IN ('connected','disconnected','syncing','error')),
        sync_error TEXT,
        last_synced_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE exchange_executions (
        connection_id TEXT NOT NULL REFERENCES exchange_connections(id) ON DELETE CASCADE,
        category TEXT NOT NULL CHECK(category IN ('spot','linear','inverse')),
        symbol TEXT NOT NULL,
        external_id TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
        PRIMARY KEY(connection_id,category,symbol,external_id)
      );
      CREATE INDEX idx_exchange_history ON exchange_executions(connection_id,occurred_at DESC,external_id);
    `);
  },
};
