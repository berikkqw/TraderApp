import type { Migration } from './index.js';
export const migration: Migration = {
  version: 13,
  up(db) {
    db.exec(`ALTER TABLE trades ADD COLUMN manual_ledger_json TEXT
      CHECK(manual_ledger_json IS NULL OR (json_valid(manual_ledger_json) AND json_type(manual_ledger_json)='object'));`);
  },
};
