import type Database from 'better-sqlite3';
import type { Migration } from './index.js';

/** Step 2: the data model for subsequent modules, with no business workflows yet. */
export const migration = {
  version: 2,
  up(db: Database.Database) {
    db.exec(`
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
        broker TEXT NOT NULL DEFAULT '' CHECK(length(broker) <= 100),
        type TEXT NOT NULL CHECK(type IN ('real', 'demo')),
        currency TEXT NOT NULL CHECK(currency IN ('USD','EUR','GBP','JPY','KZT','RUB','USDT')),
        starting_balance_minor INTEGER NOT NULL CHECK(typeof(starting_balance_minor) = 'integer' AND starting_balance_minor BETWEEN 0 AND 1000000000000),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX accounts_type_name ON accounts(type, name);

      CREATE TABLE transactions (
        id TEXT PRIMARY KEY NOT NULL,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK(type IN ('deposit', 'withdrawal')),
        amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor) = 'integer' AND amount_minor BETWEEN 1 AND 1000000000000),
        occurred_at TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= 1000),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX transactions_account_date ON transactions(account_id, occurred_at, id);

      CREATE TABLE strategies (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
        description TEXT NOT NULL DEFAULT '',
        is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0,1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX strategies_active_name ON strategies(is_archived, name);

      CREATE TABLE strategy_rules (
        id TEXT PRIMARY KEY NOT NULL,
        strategy_id TEXT NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
        text TEXT NOT NULL CHECK(length(trim(text)) > 0),
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK(sort_order >= 0),
        is_required INTEGER NOT NULL DEFAULT 1 CHECK(is_required IN (0,1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX strategy_rules_strategy_order ON strategy_rules(strategy_id, sort_order);

      CREATE TABLE instruments (
        id TEXT PRIMARY KEY NOT NULL,
        symbol TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        asset_class TEXT NOT NULL CHECK(asset_class IN ('forex','metal','index','crypto')),
        contract_size REAL CHECK(contract_size > 0),
        pip_size REAL CHECK(pip_size > 0),
        pip_value REAL CHECK(pip_value >= 0),
        quote_currency TEXT NOT NULL,
        pip_value_currency TEXT NOT NULL,
        broker TEXT NOT NULL DEFAULT '',
        broker_symbol TEXT,
        specification_status TEXT NOT NULL CHECK(specification_status IN ('verified','reference','unavailable')),
        source_url TEXT,
        specification_note TEXT NOT NULL DEFAULT '',
        min_lot REAL CHECK(min_lot > 0),
        lot_step REAL CHECK(lot_step > 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK(specification_status = 'unavailable' OR (contract_size IS NOT NULL AND pip_size IS NOT NULL AND pip_value IS NOT NULL))
      );

      CREATE TABLE trades (
        id TEXT PRIMARY KEY NOT NULL,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        strategy_id TEXT REFERENCES strategies(id) ON DELETE SET NULL,
        instrument_id TEXT REFERENCES instruments(id) ON DELETE SET NULL,
        symbol TEXT NOT NULL,
        side TEXT NOT NULL CHECK(side IN ('buy','sell')),
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
        volume REAL NOT NULL CHECK(volume > 0),
        entry_price REAL NOT NULL CHECK(entry_price > 0),
        exit_price REAL CHECK(exit_price > 0),
        stop_loss REAL CHECK(stop_loss > 0),
        take_profit REAL CHECK(take_profit > 0),
        pnl_minor INTEGER NOT NULL DEFAULT 0 CHECK(typeof(pnl_minor) = 'integer' AND pnl_minor BETWEEN -1000000000000 AND 1000000000000),
        opened_at TEXT NOT NULL,
        closed_at TEXT,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK((status = 'open' AND closed_at IS NULL) OR (status = 'closed' AND closed_at IS NOT NULL AND closed_at >= opened_at))
      );
      CREATE INDEX trades_account_status_date ON trades(account_id, status, closed_at, id);
      CREATE INDEX trades_strategy ON trades(strategy_id);
      CREATE INDEX trades_instrument ON trades(instrument_id);
      CREATE INDEX trades_opened_at ON trades(opened_at);

      CREATE TABLE trade_rule_checks (
        id TEXT PRIMARY KEY NOT NULL,
        trade_id TEXT NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
        strategy_rule_id TEXT REFERENCES strategy_rules(id) ON DELETE SET NULL,
        rule_text TEXT NOT NULL,
        is_checked INTEGER NOT NULL DEFAULT 0 CHECK(is_checked IN (0,1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(trade_id, strategy_rule_id)
      );
      CREATE INDEX trade_rule_checks_rule ON trade_rule_checks(strategy_rule_id);

      CREATE TABLE mistakes (
        id TEXT PRIMARY KEY NOT NULL,
        code TEXT NOT NULL UNIQUE,
        name_ru TEXT NOT NULL,
        name_kk TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0 CHECK(is_default IN (0,1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE trade_mistakes (
        trade_id TEXT NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
        mistake_id TEXT NOT NULL REFERENCES mistakes(id) ON DELETE RESTRICT,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        PRIMARY KEY(trade_id, mistake_id)
      );
      CREATE INDEX trade_mistakes_mistake ON trade_mistakes(mistake_id);

      CREATE TABLE journal_entries (
        id TEXT PRIMARY KEY NOT NULL,
        account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
        trade_id TEXT REFERENCES trades(id) ON DELETE SET NULL,
        entry_date TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL DEFAULT '',
        mood TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX journal_entries_account_date ON journal_entries(account_id, entry_date);
      CREATE INDEX journal_entries_trade ON journal_entries(trade_id);

      CREATE TABLE daily_plans (
        id TEXT PRIMARY KEY NOT NULL,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        plan_date TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        review TEXT NOT NULL DEFAULT '',
        max_loss_minor INTEGER CHECK(max_loss_minor IS NULL OR (typeof(max_loss_minor) = 'integer' AND max_loss_minor >= 0)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(account_id, plan_date)
      );

      CREATE TABLE drawings (
        id TEXT PRIMARY KEY NOT NULL,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        trade_id TEXT REFERENCES trades(id) ON DELETE CASCADE,
        symbol TEXT NOT NULL,
        timeframe TEXT NOT NULL,
        kind TEXT NOT NULL,
        data_json TEXT NOT NULL CHECK(json_valid(data_json)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX drawings_account_chart ON drawings(account_id, symbol, timeframe);
      CREATE INDEX drawings_trade ON drawings(trade_id);

      -- A trade attachment must belong to the same account as its parent record.
      CREATE TRIGGER journal_trade_account_insert BEFORE INSERT ON journal_entries
      WHEN NEW.trade_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM trades WHERE id = NEW.trade_id AND account_id = NEW.account_id)
      BEGIN SELECT RAISE(ABORT, 'Trade/account mismatch'); END;
      CREATE TRIGGER journal_trade_account_update BEFORE UPDATE OF trade_id, account_id ON journal_entries
      WHEN NEW.trade_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM trades WHERE id = NEW.trade_id AND account_id = NEW.account_id)
      BEGIN SELECT RAISE(ABORT, 'Trade/account mismatch'); END;
      CREATE TRIGGER drawing_trade_account_insert BEFORE INSERT ON drawings
      WHEN NEW.trade_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM trades WHERE id = NEW.trade_id AND account_id = NEW.account_id)
      BEGIN SELECT RAISE(ABORT, 'Trade/account mismatch'); END;
      CREATE TRIGGER drawing_trade_account_update BEFORE UPDATE OF trade_id, account_id ON drawings
      WHEN NEW.trade_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM trades WHERE id = NEW.trade_id AND account_id = NEW.account_id)
      BEGIN SELECT RAISE(ABORT, 'Trade/account mismatch'); END;
      CREATE TRIGGER trade_account_update BEFORE UPDATE OF account_id ON trades
      WHEN EXISTS (SELECT 1 FROM journal_entries WHERE trade_id = OLD.id AND account_id IS NOT NEW.account_id)
        OR EXISTS (SELECT 1 FROM drawings WHERE trade_id = OLD.id AND account_id IS NOT NEW.account_id)
      BEGIN SELECT RAISE(ABORT, 'Trade/account mismatch'); END;
    `);
  },
} satisfies Migration;
