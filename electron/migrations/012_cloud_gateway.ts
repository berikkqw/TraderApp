import type { Migration } from './index.js';

export const migration: Migration = {
  version: 12,
  up(db) {
    db.exec(`
      CREATE TABLE broker_cloud_gateway (
        id INTEGER PRIMARY KEY CHECK(id=1),
        region TEXT NOT NULL,
        encrypted_data BLOB NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE broker_cloud_requests (
        identity_hash TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL UNIQUE CHECK(length(transaction_id)=32),
        encrypted_data BLOB NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  },
};
