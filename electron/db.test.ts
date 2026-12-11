import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, runMigrations } from './db.js';
import { migrations, type Migration } from './migrations/index.js';
import { getSettings, setSetting } from './settings.js';
import { getAccount } from './accounts.js';

const connections: Database.Database[] = [];
const temporaryDirectories: string[] = [];
const recordedVersions = migrations.map(({ version }) => ({ version }));
const nextVersion = (migrations.at(-1)?.version ?? 0) + 1;

function connect(path = ':memory:'): Database.Database {
  const db = openDatabase(path);
  connections.push(db);
  return db;
}

afterEach(() => {
  for (const db of connections.splice(0)) {
    if (db.open) db.close();
  }
  for (const directory of temporaryDirectories.splice(0)) {
    expect(dirname(directory)).toBe(tmpdir());
    expect(basename(directory)).toMatch(/^traderapp-(seed-)?test-/);
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('database migrations', () => {
  it('upgrades existing strategies and trade checks additively without inventing risk or session data', () => {
    const db = openDatabase(':memory:', migrations.slice(0, 4));
    connections.push(db);
    const at = '2026-01-01T00:00:00.000Z';
    db.prepare(`INSERT INTO strategies(id,name,description,created_at,updated_at) VALUES ('existing','Existing','Old plan',?,?)`).run(at, at);
    db.prepare(`INSERT INTO strategy_rules(id,strategy_id,text,created_at,updated_at) VALUES ('old-rule','existing','Original check',?,?)`).run(at, at);
    db.prepare(`INSERT INTO accounts(id,name,type,currency,starting_balance_minor,created_at,updated_at) VALUES ('account','Account','demo','USD',100000,?,?)`).run(at, at);
    db.prepare(`INSERT INTO trades(id,account_id,strategy_id,symbol,side,volume,entry_price,opened_at,created_at,updated_at)
      VALUES ('old-trade','account','existing','EURUSD','buy',0.1,1.1,?,?,?)`).run(at, at, at);
    db.prepare(`INSERT INTO trade_rule_checks(id,trade_id,strategy_rule_id,rule_text,created_at,updated_at)
      VALUES ('check','old-trade','old-rule','Historical wording',?,?)`).run(at, at);
    runMigrations(db);
    expect(db.prepare(`SELECT name, markets_json, timeframes_json, is_template, template_key, translations_json FROM strategies WHERE id = 'existing'`).get())
      .toEqual({ name: 'Existing', markets_json: '[]', timeframes_json: '[]', is_template: 0, template_key: null, translations_json: '{}' });
    expect(db.prepare(`SELECT text, group_key, translations_json FROM strategy_rules WHERE id = 'old-rule'`).get())
      .toEqual({ text: 'Original check', group_key: 'entryTrigger', translations_json: '{}' });
    expect(db.prepare(`SELECT strategy_id, initial_risk_minor, session FROM trades WHERE id = 'old-trade'`).get())
      .toEqual({ strategy_id: 'existing', initial_risk_minor: null, session: null });
    expect(db.prepare(`SELECT strategy_rule_id, rule_text FROM trade_rule_checks WHERE id = 'check'`).get())
      .toEqual({ strategy_rule_id: 'old-rule', rule_text: 'Historical wording' });
    expect(db.prepare('SELECT count(*) AS n FROM strategies WHERE is_template = 1').get()).toEqual({ n: 8 });
    for (const sql of [
      `UPDATE strategies SET markets_json = '{}' WHERE id = 'existing'`,
      `UPDATE strategies SET timeframes_json = 'invalid' WHERE id = 'existing'`,
      `UPDATE strategy_rules SET group_key = 'unknown' WHERE id = 'old-rule'`,
      `UPDATE trades SET initial_risk_minor = 0 WHERE id = 'old-trade'`,
      `UPDATE trades SET initial_risk_minor = 1.5 WHERE id = 'old-trade'`,
      `UPDATE trades SET session = 'unknown' WHERE id = 'old-trade'`,
    ]) expect(() => db.exec(sql)).toThrow();
    db.prepare(`UPDATE trades SET initial_risk_minor = 100, session = 'asia' WHERE id = 'old-trade'`).run();
    expect(db.pragma('foreign_key_check')).toEqual([]);
    runMigrations(db);
    expect(db.prepare('SELECT count(*) AS n FROM strategies WHERE is_template = 1').get()).toEqual({ n: 8 });
  });

  it('upgrades an existing manual ledger to broker schema without changing its money', () => {
    const db = openDatabase(':memory:', migrations.slice(0, 3));
    connections.push(db);
    const at = '2026-01-01T00:00:00.000Z';
    db.prepare(`INSERT INTO accounts(id,name,broker,type,currency,starting_balance_minor,created_at,updated_at)
      VALUES ('existing','Existing','XM','real','USD',10000,?,?)`).run(at, at);
    db.prepare(`INSERT INTO transactions(id,account_id,type,amount_minor,occurred_at,created_at,updated_at)
      VALUES ('cash','existing','deposit',500,?,?,?)`).run(at, at, at);
    runMigrations(db);
    const details = getAccount(db, { id: 'existing' });
    expect(details.account).toMatchObject({ currentBalanceMinor: 10500, source: 'manual', syncStatus: 'idle', hasCredentials: false, syncWarnings: [] });
    expect(details.transactions[0]).toMatchObject({ source: 'manual', externalTicket: null, amountMinor: 500 });
    expect(details.positions).toEqual([]);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('seeds localized reference data once and preserves user edits on reopen', () => {
    const directory = mkdtempSync(join(tmpdir(), 'traderapp-seed-test-'));
    temporaryDirectories.push(directory);
    const path = join(directory, 'traderapp.sqlite');
    const initial = connect(path);
    const mistakes = initial.prepare('SELECT code, name_ru, name_kk, is_default FROM mistakes ORDER BY code').all() as {
      code: string; name_ru: string; name_kk: string; is_default: number;
    }[];
    expect(mistakes.map(({ code }) => code)).toEqual([
      'entered_early', 'fomo', 'ignored_plan', 'moved_sl', 'oversized_lot', 'revenge_trade',
    ]);
    for (const row of mistakes) {
      expect(row.name_ru.trim().length).toBeGreaterThan(0);
      expect(row.name_kk.trim().length).toBeGreaterThan(0);
      expect(row.name_kk).not.toBe(row.name_ru);
      expect(row.is_default).toBe(1);
    }
    expect(initial.prepare('SELECT symbol FROM instruments ORDER BY symbol').all()).toEqual(
      ['BTCUSDT', 'EURUSD', 'GBPUSD', 'NAS100', 'US30', 'USDJPY', 'XAUUSD'].map((symbol) => ({ symbol })),
    );
    expect(initial.prepare(`SELECT pip_size, pip_value, pip_value_currency, specification_status
      FROM instruments WHERE symbol = 'USDJPY'`).get()).toEqual({
      pip_size: 0.01, pip_value: 1000, pip_value_currency: 'JPY', specification_status: 'reference',
    });
    const pending = initial.prepare(`SELECT symbol, contract_size, pip_size, pip_value, specification_status, specification_note
      FROM instruments WHERE symbol IN ('XAUUSD','US30','NAS100','BTCUSDT') ORDER BY symbol`).all() as {
      symbol: string; contract_size: number | null; pip_size: number | null; pip_value: number | null;
      specification_status: string; specification_note: string;
    }[];
    expect(pending).toHaveLength(4);
    for (const row of pending) {
      expect(row).toMatchObject({ contract_size: null, pip_size: null, pip_value: null, specification_status: 'unavailable' });
      expect(row.specification_note.length).toBeGreaterThan(0);
    }
    expect(initial.prepare(`SELECT broker_symbol, quote_currency FROM instruments WHERE symbol = 'BTCUSDT'`).get())
      .toEqual({ broker_symbol: null, quote_currency: 'USDT' });
    initial.prepare(`UPDATE instruments SET pip_value = ?, specification_note = ? WHERE symbol = 'EURUSD'`).run(9.5, 'User verified account-specific value');
    initial.prepare(`UPDATE mistakes SET name_ru = ? WHERE code = 'moved_sl'`).run('My custom wording');
    initial.close();

    const reopened = connect(path);
    runMigrations(reopened);
    expect(reopened.prepare('SELECT count(*) AS count FROM mistakes').get()).toEqual({ count: 6 });
    expect(reopened.prepare('SELECT count(*) AS count FROM instruments').get()).toEqual({ count: 7 });
    expect(reopened.prepare(`SELECT pip_value, specification_note FROM instruments WHERE symbol = 'EURUSD'`).get())
      .toEqual({ pip_value: 9.5, specification_note: 'User verified account-specific value' });
    expect(reopened.prepare(`SELECT name_ru FROM mistakes WHERE code = 'moved_sl'`).get()).toEqual({ name_ru: 'My custom wording' });
    expect(reopened.prepare('SELECT version FROM schema_migrations ORDER BY version').all()).toEqual(recordedVersions);
  });

  it('upgrades a step 1 database without replacing its saved language', () => {
    const db = openDatabase(':memory:', migrations.slice(0, 1));
    connections.push(db);
    setSetting(db, { key: 'language', value: 'kk' });
    runMigrations(db);
    expect(getSettings(db)).toEqual({ language: 'kk', theme: 'night' });
    expect(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all()).toEqual(recordedVersions);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    expect(tables.map(({ name }) => name)).toEqual(expect.arrayContaining([
      'settings', 'accounts', 'transactions', 'strategies', 'strategy_rules', 'trades', 'trade_rule_checks',
      'mistakes', 'trade_mistakes', 'journal_entries', 'daily_plans', 'drawings', 'instruments',
    ]));
    expect(db.pragma('foreign_key_check')).toEqual([]);
    runMigrations(db);
    expect(getSettings(db).language).toBe('kk');
  });

  it('creates defaults once and preserves settings when the database is reopened', () => {
    const directory = mkdtempSync(join(tmpdir(), 'traderapp-test-'));
    temporaryDirectories.push(directory);
    const path = join(directory, 'traderapp.sqlite');
    const initial = connect(path);
    expect(getSettings(initial)).toEqual({ language: 'ru', theme: 'night' });
    setSetting(initial, { key: 'language', value: 'kk' });
    initial.close();

    const reopened = connect(path);
    expect(getSettings(reopened)).toEqual({ language: 'kk', theme: 'night' });
    expect(reopened.prepare('SELECT version FROM schema_migrations ORDER BY version').all()).toEqual(recordedVersions);
    expect(reopened.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(reopened.pragma('journal_mode', { simple: true })).toBe('wal');
  });

  it('rolls back both schema and data changes when a migration fails', () => {
    const db = connect();
    const failingMigration: Migration = {
      version: nextVersion,
      up(connection) {
        connection.exec('CREATE TABLE partial_change (id INTEGER PRIMARY KEY)');
        connection.prepare('UPDATE settings SET value = ? WHERE key = ?').run('kk', 'language');
        throw new Error('Simulated migration failure');
      },
    };
    expect(() => runMigrations(db, [...migrations, failingMigration])).toThrow('Simulated migration failure');
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'partial_change'").get()).toBeUndefined();
    expect(getSettings(db).language).toBe('ru');
    expect(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all()).toEqual(recordedVersions);

    // A later startup can safely retry the unapplied migration.
    runMigrations(db, [...migrations, {
      version: nextVersion,
      up(connection) {
        connection.exec('CREATE TABLE partial_change (id INTEGER PRIMARY KEY)');
      },
    }]);
    expect(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all()).toEqual([
      ...recordedVersions, { version: nextVersion },
    ]);
  });

  it.each([
    [1, 1],
    [2, 1],
    [0],
    [-1],
    [1.5],
  ])('rejects invalid migration registry versions %j before executing migrations', (...versions) => {
    const db = connect();
    let executed = false;
    const invalidMigrations = versions.map((version) => ({
      version,
      up() { executed = true; },
    }));
    expect(() => runMigrations(db, invalidMigrations)).toThrow('unique positive versions');
    expect(executed).toBe(false);
  });

  it('refuses databases with migrations unknown to this application version', () => {
    const db = connect();
    db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(99);
    expect(() => runMigrations(db)).toThrow('unknown migration 99');
    expect(getSettings(db)).toEqual({ language: 'ru', theme: 'night' });
  });

  it('refuses a migration history with a missing earlier version', () => {
    const db = connect();
    const next: Migration = { version: nextVersion, up() {} };
    runMigrations(db, [...migrations, next]);
    db.prepare('DELETE FROM schema_migrations WHERE version = ?').run(1);
    expect(() => runMigrations(db, [...migrations, next])).toThrow('history is incomplete');
  });

  it('closes a newly opened database when startup migration fails', () => {
    let failedConnection: Database.Database | undefined;
    expect(() => openDatabase(':memory:', [{
      version: 1,
      up(db) {
        failedConnection = db;
        throw new Error('Startup migration failure');
      },
    }])).toThrow('Startup migration failure');
    expect(failedConnection?.open).toBe(false);
  });
});

describe('settings repository', () => {
  it('normalizes legacy dark without a destructive migration and persists all new themes', () => {
    const db = connect();
    expect(db.prepare('SELECT value FROM settings WHERE key = ?').get('theme')).toEqual({ value: 'dark' });
    expect(getSettings(db).theme).toBe('night');
    for (const theme of ['day', 'system', 'night'] as const) {
      expect(setSetting(db, { key: 'theme', value: theme }).theme).toBe(theme);
      expect(db.prepare('SELECT value FROM settings WHERE key = ?').get('theme')).toEqual({ value: theme });
    }
    expect(setSetting(db, { key: 'theme', value: 'dark' }).theme).toBe('night');
    expect(db.prepare('SELECT value FROM settings WHERE key = ?').get('theme')).toEqual({ value: 'night' });
  });
  it('persists supported language and theme updates and returns the full settings', () => {
    const db = connect();
    expect(setSetting(db, { key: 'language', value: 'kk' })).toEqual({ language: 'kk', theme: 'night' });
    expect(setSetting(db, { key: 'theme', value: 'dark' })).toEqual({ language: 'kk', theme: 'night' });
    expect(setSetting(db, { key: 'language', value: 'ru' })).toEqual({ language: 'ru', theme: 'night' });
    expect(getSettings(db)).toEqual({ language: 'ru', theme: 'night' });
  });

  it.each([
    undefined,
    null,
    'language',
    [],
    {},
    { key: 'language' },
    { value: 'ru' },
    { key: 'language', value: 'fr' },
    { key: 'language', value: 1 },
    { key: 'theme', value: 'light' },
    { key: 'unknown', value: 'ru' },
    { key: "language'; DROP TABLE settings; --", value: 'ru' },
    { key: 'language', value: 'kk', extra: true },
  ])('rejects malformed IPC payload %j without modifying settings', (request) => {
    const db = connect();
    expect(() => setSetting(db, request)).toThrow();
    expect(getSettings(db)).toEqual({ language: 'ru', theme: 'night' });
  });

  it('reports corrupt persisted settings instead of silently replacing them', () => {
    const db = connect();
    db.prepare('UPDATE settings SET value = ? WHERE key = ?').run('invalid', 'theme');
    expect(() => getSettings(db)).toThrow('missing or invalid');
    expect(() => setSetting(db, { key: 'language', value: 'kk' })).toThrow('missing or invalid');
    expect(db.prepare('SELECT value FROM settings WHERE key = ?').get('language')).toEqual({ value: 'ru' });
  });

  it('rejects updates to a missing settings row', () => {
    const db = connect();
    db.prepare('DELETE FROM settings WHERE key = ?').run('language');
    expect(() => setSetting(db, { key: 'language', value: 'kk' })).toThrow('setting is missing');
  });
});
