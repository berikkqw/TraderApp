import type Database from 'better-sqlite3';
import type { Migration } from './index.js';
import { defaultSessionSettings } from '../../shared/archive.js';

/** Archive visibility is independent of immutable ledger and broker identities. */
export const migration = {
  version: 7,
  up(db: Database.Database) {
    db.exec(`
      ALTER TABLE trades ADD COLUMN archive_deleted_at TEXT;
      CREATE INDEX trades_archive_close ON trades(archive_deleted_at,status,closed_at,id);
      CREATE INDEX trades_archive_account_close ON trades(account_id,archive_deleted_at,status,closed_at,id);
      ALTER TABLE mistakes ADD COLUMN retired_at TEXT;
      CREATE INDEX mistakes_retired ON mistakes(retired_at,code);
    `);
    db.prepare('INSERT INTO settings(key,value) VALUES (?,?)').run('archive_sessions', JSON.stringify(defaultSessionSettings));
  },
} satisfies Migration;
