import type Database from 'better-sqlite3';
import type { Migration } from './index.js';

/** Instrument drawings are independent of accounts; preserve earlier attachment rows. */
export const migration = {
  version: 9,
  foreignKeysOff: true,
  up(db: Database.Database) {
    const original = (db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='drawings'").get() as { sql: string }).sql;
    const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='drawings' AND sql IS NOT NULL").all() as { sql: string }[];
    const triggers = db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger'").all() as { name: string; sql: string }[];
    const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
    const columns = (db.pragma('table_info(drawings)') as { name: string }[]).map(column => quote(column.name)).join(',');
    if (!original.includes('account_id TEXT NOT NULL')) throw new Error('Unexpected drawings schema for chart upgrade.');
    const next = original.replace(/^CREATE TABLE\s+["`[]?drawings["`\]]?/i, 'CREATE TABLE drawings_next')
      .replace('account_id TEXT NOT NULL', 'account_id TEXT');
    for (const trigger of triggers) db.exec(`DROP TRIGGER ${quote(trigger.name)}`);
    db.exec(next);
    db.exec(`INSERT INTO drawings_next (${columns}) SELECT ${columns} FROM drawings; DROP TABLE drawings; ALTER TABLE drawings_next RENAME TO drawings;`);
    for (const index of indexes) db.exec(index.sql);
    for (const trigger of triggers) db.exec(trigger.sql);
    db.exec(`ALTER TABLE drawings ADD COLUMN provider TEXT CHECK(provider IS NULL OR provider IN ('binance','forex'));
      CREATE INDEX drawings_provider_symbol ON drawings(provider,symbol,created_at,id);
      CREATE TRIGGER chart_drawing_scope_insert BEFORE INSERT ON drawings
      WHEN NEW.provider IS NOT NULL AND (NEW.account_id IS NOT NULL OR NEW.trade_id IS NOT NULL)
      BEGIN SELECT RAISE(ABORT,'Chart drawing must be instrument scoped'); END;
      CREATE TRIGGER chart_drawing_scope_update BEFORE UPDATE ON drawings
      WHEN NEW.provider IS NOT NULL AND (NEW.account_id IS NOT NULL OR NEW.trade_id IS NOT NULL)
      BEGIN SELECT RAISE(ABORT,'Chart drawing must be instrument scoped'); END;
    `);
  },
} satisfies Migration;
