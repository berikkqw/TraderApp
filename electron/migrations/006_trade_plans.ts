import type Database from 'better-sqlite3';
import type { Migration } from './index.js';
import { defaultDisciplineSettings } from '../../shared/tradePlans.js';

/** Rebuild only the status constraints; keep every existing column and dependent index. */
export const migration = {
  version: 6,
  foreignKeysOff: true,
  up(db: Database.Database) {
    const original = (db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='trades'").get() as { sql: string }).sql;
    const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='trades' AND sql IS NOT NULL").all() as { sql: string }[];
    // External ownership triggers also reference trades; suspend them while its name is absent.
    const triggers = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger'").all() as { name: string; sql: string }[];
    const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
    const columns = (db.pragma('table_info(trades)') as { name: string }[]).map(column => quote(column.name)).join(',');
    if (!original.includes("status IN ('open','closed')") || !original.includes("status = 'open' AND closed_at IS NULL")) throw new Error('Unexpected trades schema for planning upgrade.');
    const next = original.replace(/^CREATE TABLE\s+["`[]?trades["`\]]?/i, 'CREATE TABLE trades_next')
      .replace("status IN ('open','closed')", "status IN ('planned','open','closed','expired','cancelled')")
      .replace("status = 'open' AND closed_at IS NULL", "status IN ('planned','open','expired','cancelled') AND closed_at IS NULL");
    for (const trigger of triggers) db.exec(`DROP TRIGGER ${quote(trigger.name)}`);
    db.exec(next);
    db.exec(`INSERT INTO trades_next (${columns}) SELECT ${columns} FROM trades; DROP TABLE trades; ALTER TABLE trades_next RENAME TO trades;`);
    for (const index of indexes) db.exec(index.sql);
    for (const trigger of triggers) db.exec(trigger.sql);
    db.exec(`
      ALTER TABLE trades ADD COLUMN valid_until TEXT;
      ALTER TABLE trades ADD COLUMN plan_entry REAL CHECK(plan_entry IS NULL OR plan_entry > 0);
      ALTER TABLE trades ADD COLUMN plan_sl REAL CHECK(plan_sl IS NULL OR plan_sl > 0);
      ALTER TABLE trades ADD COLUMN plan_tp REAL CHECK(plan_tp IS NULL OR plan_tp > 0);
      ALTER TABLE trades ADD COLUMN plan_lots REAL CHECK(plan_lots IS NULL OR plan_lots > 0);
      ALTER TABLE trades ADD COLUMN is_planned INTEGER NOT NULL DEFAULT 0 CHECK(is_planned IN (0,1));
      ALTER TABLE trades ADD COLUMN entry_tolerance REAL CHECK(entry_tolerance IS NULL OR entry_tolerance >= 0);
      ALTER TABLE trades ADD COLUMN lot_deviation_percent REAL CHECK(lot_deviation_percent IS NULL OR lot_deviation_percent BETWEEN 0 AND 100);
      ALTER TABLE trades ADD COLUMN pip_size_snapshot REAL CHECK(pip_size_snapshot IS NULL OR pip_size_snapshot > 0);
      ALTER TABLE trades ADD COLUMN pip_value_snapshot REAL CHECK(pip_value_snapshot IS NULL OR pip_value_snapshot > 0);
      ALTER TABLE trades ADD COLUMN plan_snapshot_json TEXT CHECK(plan_snapshot_json IS NULL OR (json_valid(plan_snapshot_json) AND json_type(plan_snapshot_json)='object'));
      ALTER TABLE trades ADD COLUMN linked_execution_json TEXT CHECK(linked_execution_json IS NULL OR (json_valid(linked_execution_json) AND json_type(linked_execution_json)='object'));
      ALTER TABLE trades ADD COLUMN compliance_flags_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(compliance_flags_json) AND json_type(compliance_flags_json)='array');
      ALTER TABLE trades ADD COLUMN candidate_plan_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(candidate_plan_ids_json) AND json_type(candidate_plan_ids_json)='array');
      ALTER TABLE trades ADD COLUMN setup TEXT NOT NULL DEFAULT '' CHECK(length(setup)<=10000);
      ALTER TABLE trades ADD COLUMN screenshot_id TEXT;
      ALTER TABLE trades ADD COLUMN emotion_rating INTEGER CHECK(emotion_rating IS NULL OR (typeof(emotion_rating)='integer' AND emotion_rating BETWEEN 1 AND 5));
      ALTER TABLE trades ADD COLUMN emotion_text TEXT NOT NULL DEFAULT '' CHECK(length(emotion_text)<=2000);
      ALTER TABLE trades ADD COLUMN floating_pnl_minor INTEGER CHECK(floating_pnl_minor IS NULL OR (typeof(floating_pnl_minor)='integer' AND floating_pnl_minor BETWEEN -1000000000000 AND 1000000000000));
      ALTER TABLE trades ADD COLUMN broker_cycle_key TEXT;
      ALTER TABLE trades ADD COLUMN match_suppressed INTEGER NOT NULL DEFAULT 0 CHECK(match_suppressed IN (0,1));
      UPDATE trades SET compliance_flags_json='["UNPLANNED_TRADE"]' WHERE status IN ('open','closed');
      CREATE UNIQUE INDEX trades_account_cycle ON trades(account_id, broker_cycle_key) WHERE broker_cycle_key IS NOT NULL;
      CREATE INDEX trades_plan_candidates ON trades(account_id, status, is_planned, valid_until);
      ALTER TABLE trade_rule_checks ADD COLUMN is_required INTEGER NOT NULL DEFAULT 0 CHECK(is_required IN (0,1));
      ALTER TABLE trade_rule_checks ADD COLUMN post_hoc INTEGER NOT NULL DEFAULT 1 CHECK(post_hoc IN (0,1));
      ALTER TABLE daily_plans ADD COLUMN structured_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(structured_json) AND json_type(structured_json)='object');
      ALTER TABLE daily_plans ADD COLUMN max_trades INTEGER CHECK(max_trades IS NULL OR (typeof(max_trades)='integer' AND max_trades BETWEEN 0 AND 1000));
      CREATE TABLE broker_realizations (
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        external_ticket TEXT NOT NULL,
        trade_id TEXT NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
        pnl_minor INTEGER NOT NULL CHECK(typeof(pnl_minor)='integer' AND pnl_minor BETWEEN -1000000000000 AND 1000000000000),
        closed_at TEXT NOT NULL,
        payload_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(payload_json) AND json_type(payload_json)='object'),
        PRIMARY KEY(account_id, external_ticket)
      );
      CREATE INDEX broker_realizations_trade ON broker_realizations(trade_id);
      CREATE INDEX broker_realizations_account_date ON broker_realizations(account_id, closed_at);
      CREATE TRIGGER realization_account_insert BEFORE INSERT ON broker_realizations
      WHEN NOT EXISTS(SELECT 1 FROM trades WHERE id=NEW.trade_id AND account_id=NEW.account_id)
      BEGIN SELECT RAISE(ABORT, 'Trade/account mismatch'); END;
      CREATE TRIGGER realization_account_update BEFORE UPDATE OF trade_id,account_id ON broker_realizations
      WHEN NOT EXISTS(SELECT 1 FROM trades WHERE id=NEW.trade_id AND account_id=NEW.account_id)
      BEGIN SELECT RAISE(ABORT, 'Trade/account mismatch'); END;
      CREATE TRIGGER realization_trade_account_update BEFORE UPDATE OF account_id ON trades
      WHEN EXISTS(SELECT 1 FROM broker_realizations WHERE trade_id=OLD.id AND account_id IS NOT NEW.account_id)
      BEGIN SELECT RAISE(ABORT, 'Trade/account mismatch'); END;
    `);
    db.prepare('INSERT INTO settings(key,value) VALUES (?,?)').run('discipline', JSON.stringify(defaultDisciplineSettings));
  },
} satisfies Migration;
