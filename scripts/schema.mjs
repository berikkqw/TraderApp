import { openDatabase } from '../dist-electron/electron/db.js';

// Inspect a migrated in-memory database; never touch the user's data.
const db = openDatabase(':memory:');
try {
  console.log('TraderApp schema (including applied startup migrations)');
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  for (const { name } of tables) {
    const columns = db.prepare('SELECT name, type, pk, "notnull" AS required FROM pragma_table_info(?)').all(name);
    const foreignKeys = db.prepare('SELECT "from", "table", "to", on_delete FROM pragma_foreign_key_list(?)').all(name);
    const indexes = db.prepare('SELECT name FROM pragma_index_list(?)').all(name);
    console.log(`\n${name}: ${columns.map(column => `${column.name} ${column.type}${column.pk ? ' PK' : column.required ? ' NOT NULL' : ''}`).join(', ')}`);
    for (const fk of foreignKeys) console.log(`  FK ${fk.from} -> ${fk.table}.${fk.to} (DELETE ${fk.on_delete})`);
    if (indexes.length) console.log(`  Indexes: ${indexes.map(index => index.name).join(', ')}`);
  }
  console.log('\nSeeded instrument specifications (pip value in quote currency per lot):');
  console.table(db.prepare('SELECT symbol, broker_symbol, contract_size, pip_size, pip_value, pip_value_currency, specification_status FROM instruments ORDER BY symbol').all());
  console.log('\nDefault mistake codes:');
  console.log(db.prepare('SELECT code FROM mistakes WHERE is_default = 1 ORDER BY code').all().map(row => row.code).join(', '));
  console.log('\nBuilt-in strategy templates:');
  console.table(db.prepare(`SELECT s.template_key, s.name, count(r.id) AS rules
    FROM strategies s LEFT JOIN strategy_rules r ON r.strategy_id = s.id
    WHERE s.is_template = 1 GROUP BY s.id ORDER BY s.template_key`).all());
} finally {
  db.close();
}
