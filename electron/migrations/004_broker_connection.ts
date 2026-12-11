import type Database from 'better-sqlite3';
import type { Migration } from './index.js';

export const migration = {
  version: 4,
  up(db: Database.Database) {
    db.exec(`
      ALTER TABLE accounts ADD COLUMN source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','mt5','import'));
      -- These two TEXT fields contain safeStorage ciphertext encoded as base64.
      ALTER TABLE accounts ADD COLUMN broker_login TEXT;
      ALTER TABLE accounts ADD COLUMN broker_server TEXT;
      ALTER TABLE accounts ADD COLUMN broker_identity_hash TEXT;
      ALTER TABLE accounts ADD COLUMN last_synced_at TEXT;
      ALTER TABLE accounts ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'idle' CHECK(sync_status IN ('idle','syncing','synced','error','disconnected'));
      ALTER TABLE accounts ADD COLUMN sync_error TEXT;
      ALTER TABLE accounts ADD COLUMN sync_interval_minutes INTEGER NOT NULL DEFAULT 0 CHECK(sync_interval_minutes BETWEEN 0 AND 1440);
      ALTER TABLE accounts ADD COLUMN broker_balance_minor INTEGER;
      ALTER TABLE accounts ADD COLUMN broker_equity_minor INTEGER;
      ALTER TABLE accounts ADD COLUMN broker_positions_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(broker_positions_json));
      ALTER TABLE accounts ADD COLUMN sync_warnings_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(sync_warnings_json));
      CREATE UNIQUE INDEX accounts_broker_identity ON accounts(broker_identity_hash) WHERE broker_identity_hash IS NOT NULL;
      CREATE TABLE broker_credentials (
        account_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        encrypted_data BLOB NOT NULL,
        updated_at TEXT NOT NULL
      );
      ALTER TABLE trades ADD COLUMN external_ticket TEXT;
      ALTER TABLE trades ADD COLUMN external_position_id TEXT;
      ALTER TABLE trades ADD COLUMN ticket_kind TEXT CHECK(ticket_kind IN ('deal','position','order'));
      ALTER TABLE trades ADD COLUMN source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','mt5','import'));
      ALTER TABLE trades ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK(needs_review IN (0,1));
      ALTER TABLE trades ADD COLUMN review_reason TEXT;
      CREATE UNIQUE INDEX trades_account_ticket ON trades(account_id, external_ticket) WHERE external_ticket IS NOT NULL;
      CREATE INDEX trades_account_position ON trades(account_id, external_position_id);
      CREATE INDEX trades_account_review ON trades(account_id, needs_review);
      ALTER TABLE transactions ADD COLUMN source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','mt5','import'));
      ALTER TABLE transactions ADD COLUMN external_ticket TEXT;
      CREATE UNIQUE INDEX transactions_account_ticket ON transactions(account_id, external_ticket) WHERE external_ticket IS NOT NULL;
    `);
  },
} satisfies Migration;
