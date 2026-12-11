import type { Migration } from './index.js';
import type { ExchangeIncome, ExchangeSnapshot } from '../../shared/exchanges.js';
export const migration: Migration = { version: 22, up(db) {
  db.exec(`CREATE TABLE exchange_income (
    connection_id TEXT NOT NULL REFERENCES exchange_connections(id) ON DELETE CASCADE,
    income_type TEXT NOT NULL, external_id TEXT NOT NULL, occurred_at TEXT NOT NULL,
    payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
    PRIMARY KEY(connection_id,income_type,external_id));
    CREATE INDEX idx_exchange_income_time ON exchange_income(connection_id,occurred_at);`);
  const put = db.prepare('INSERT OR IGNORE INTO exchange_income VALUES(?,?,?,?,?)');
  for (const r of db.prepare('SELECT id,snapshot_json AS snapshot FROM exchange_connections').all() as {id:string;snapshot:string}[]) {
    const snapshot = JSON.parse(r.snapshot) as ExchangeSnapshot;
    for (const item of snapshot.futures?.income ?? [] as ExchangeIncome[]) put.run(r.id,item.type,item.externalId,item.occurredAt,JSON.stringify(item));
  }
} };
