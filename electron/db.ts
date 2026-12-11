import Database from 'better-sqlite3';
import { migrations, type Migration } from './migrations/index.js';

/** Apply the explicit migration registry in order; each migration is atomic. */
export function runMigrations(
  db: Database.Database,
  orderedMigrations: readonly Migration[] = migrations,
): void {
  let previousVersion = 0;
  for (const migration of orderedMigrations) {
    if (!Number.isSafeInteger(migration.version) || migration.version <= previousVersion) {
      throw new Error('Migrations must have unique positive versions in increasing order.');
    }
    previousVersion = migration.version;
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const applied = db.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as {
    version: number;
  }[];
  const knownVersions = new Set(orderedMigrations.map((migration) => migration.version));
  for (const row of applied) {
    if (!knownVersions.has(row.version)) {
      throw new Error(`Database contains unknown migration ${row.version}. Use a compatible app version.`);
    }
  }
  for (let index = 0; index < applied.length; index += 1) {
    if (applied[index].version !== orderedMigrations[index]?.version) {
      throw new Error('Database migration history is incomplete or out of order.');
    }
  }

  const recordMigration = db.prepare('INSERT INTO schema_migrations (version) VALUES (?)');
  for (const migration of orderedMigrations.slice(applied.length)) {
    const foreignKeysEnabled = db.pragma('foreign_keys', { simple: true }) === 1;
    if (migration.foreignKeysOff) {
      if (db.inTransaction) throw new Error('A table-rebuild migration cannot run inside an existing transaction.');
      db.pragma('foreign_keys = OFF');
      if (db.pragma('foreign_keys', { simple: true }) !== 0) throw new Error('Could not suspend foreign keys for table rebuild.');
    }
    try {
      db.transaction(() => {
        migration.up(db);
        if (migration.foreignKeysOff && (db.pragma('foreign_key_check') as unknown[]).length !== 0) throw new Error('Migration failed foreign key integrity check.');
        recordMigration.run(migration.version);
      })();
    } finally {
      if (migration.foreignKeysOff) db.pragma(`foreign_keys = ${foreignKeysEnabled ? 'ON' : 'OFF'}`);
    }
  }
}

/** Owned by the Electron main process; close the returned connection on shutdown. */
export function openDatabase(
  path: string,
  orderedMigrations: readonly Migration[] = migrations,
): Database.Database {
  const db = new Database(path);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    runMigrations(db, orderedMigrations);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
