import type { Migration } from './index.js';
export const migration:Migration={version:24,up(db){db.exec(`
CREATE TABLE protection_rules(account TEXT PRIMARY KEY, enabled INTEGER NOT NULL, limit_amount REAL NOT NULL, fee_percent REAL NOT NULL, slippage_percent REAL NOT NULL);
CREATE TABLE protection_latches(account TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY(account,day));
CREATE TABLE signal_validity(signal_id TEXT PRIMARY KEY REFERENCES signal_archive(id) ON DELETE CASCADE, status TEXT NOT NULL, price REAL, checked_at INTEGER, last_bar INTEGER);
CREATE TABLE execution_comparisons(id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES exchange_connections(id) ON DELETE CASCADE, signal_id TEXT NOT NULL REFERENCES signal_archive(id), payload_json TEXT NOT NULL);
CREATE TABLE comparison_fills(account TEXT NOT NULL REFERENCES exchange_connections(id) ON DELETE CASCADE, fill_key TEXT NOT NULL, comparison_id TEXT NOT NULL REFERENCES execution_comparisons(id) ON DELETE CASCADE, PRIMARY KEY(account,fill_key));
CREATE TABLE comparison_funding(account TEXT NOT NULL REFERENCES exchange_connections(id) ON DELETE CASCADE, income_key TEXT NOT NULL, comparison_id TEXT NOT NULL REFERENCES execution_comparisons(id) ON DELETE CASCADE, PRIMARY KEY(account,income_key));
ALTER TABLE telegram_deliveries ADD COLUMN signal_id TEXT;
ALTER TABLE telegram_deliveries ADD COLUMN validity_sent TEXT;
`);}};
