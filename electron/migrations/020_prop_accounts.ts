import type { Migration } from './index.js';
export const migration: Migration = { version:20, up(db) {
  db.exec(`CREATE TABLE prop_accounts(account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, rules_json TEXT NOT NULL);
    CREATE TABLE prop_cycles(id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      started_at TEXT NOT NULL, ended_at TEXT, opening_balance_minor INTEGER NOT NULL, rules_json TEXT NOT NULL,
      payout_minor INTEGER NOT NULL DEFAULT 0, trader_minor INTEGER NOT NULL DEFAULT 0, company_minor INTEGER NOT NULL DEFAULT 0);
    CREATE UNIQUE INDEX prop_active_cycle ON prop_cycles(account_id) WHERE ended_at IS NULL;
    CREATE INDEX prop_cycle_history ON prop_cycles(account_id,started_at);
    CREATE TABLE trade_signals(trade_id TEXT PRIMARY KEY REFERENCES trades(id) ON DELETE CASCADE,
      signal_id TEXT NOT NULL, snapshot_json TEXT NOT NULL);
    CREATE INDEX trade_signal_lookup ON trade_signals(signal_id);
    CREATE TRIGGER prop_source_locked BEFORE UPDATE OF source ON accounts
      WHEN EXISTS(SELECT 1 FROM prop_accounts WHERE account_id=OLD.id) AND NEW.source!='manual'
      BEGIN SELECT RAISE(ABORT,'PROP_HISTORY_LOCKED'); END;
    CREATE TRIGGER prop_capital_locked BEFORE UPDATE OF starting_balance_minor,currency ON accounts
      WHEN EXISTS(SELECT 1 FROM prop_accounts WHERE account_id=OLD.id) AND (OLD.starting_balance_minor IS NOT NEW.starting_balance_minor OR OLD.currency IS NOT NEW.currency)
      BEGIN SELECT RAISE(ABORT,'PROP_HISTORY_LOCKED'); END;
    CREATE TRIGGER prop_trade_insert BEFORE INSERT ON trades
      WHEN EXISTS(SELECT 1 FROM prop_cycles WHERE account_id=NEW.account_id AND ended_at IS NULL AND NEW.opened_at<started_at)
      BEGIN SELECT RAISE(ABORT,'PROP_HISTORY_LOCKED'); END;
    CREATE TRIGGER prop_trade_update BEFORE UPDATE OF account_id,opened_at,closed_at,pnl_minor,status,entry_price,exit_price,volume ON trades
      WHEN EXISTS(SELECT 1 FROM prop_cycles WHERE account_id=OLD.account_id AND ended_at IS NULL AND (OLD.opened_at<started_at OR NEW.opened_at<started_at))
      AND (OLD.account_id IS NOT NEW.account_id OR OLD.opened_at IS NOT NEW.opened_at OR OLD.closed_at IS NOT NEW.closed_at OR OLD.pnl_minor IS NOT NEW.pnl_minor OR OLD.status IS NOT NEW.status OR OLD.entry_price IS NOT NEW.entry_price OR OLD.exit_price IS NOT NEW.exit_price OR OLD.volume IS NOT NEW.volume)
      BEGIN SELECT RAISE(ABORT,'PROP_HISTORY_LOCKED'); END;
    CREATE TRIGGER prop_trade_delete BEFORE DELETE ON trades
      WHEN EXISTS(SELECT 1 FROM accounts WHERE id=OLD.account_id) AND EXISTS(SELECT 1 FROM prop_cycles WHERE account_id=OLD.account_id AND ended_at IS NULL AND OLD.opened_at<started_at)
      BEGIN SELECT RAISE(ABORT,'PROP_HISTORY_LOCKED'); END;
    CREATE TRIGGER prop_cash_insert BEFORE INSERT ON transactions
      WHEN EXISTS(SELECT 1 FROM prop_cycles WHERE account_id=NEW.account_id AND ended_at IS NULL AND NEW.occurred_at<started_at)
      BEGIN SELECT RAISE(ABORT,'PROP_HISTORY_LOCKED'); END;
    CREATE TRIGGER prop_cash_update BEFORE UPDATE ON transactions
      WHEN EXISTS(SELECT 1 FROM prop_cycles WHERE account_id=OLD.account_id AND ended_at IS NULL AND (OLD.occurred_at<started_at OR NEW.occurred_at<started_at OR OLD.note LIKE 'PROP_PAYOUT:%'))
      BEGIN SELECT RAISE(ABORT,'PROP_HISTORY_LOCKED'); END;
    CREATE TRIGGER prop_cash_delete BEFORE DELETE ON transactions
      WHEN EXISTS(SELECT 1 FROM accounts WHERE id=OLD.account_id) AND EXISTS(SELECT 1 FROM prop_cycles WHERE account_id=OLD.account_id AND ended_at IS NULL AND (OLD.occurred_at<started_at OR OLD.note LIKE 'PROP_PAYOUT:%'))
      BEGIN SELECT RAISE(ABORT,'PROP_HISTORY_LOCKED'); END;
  `);
} };
