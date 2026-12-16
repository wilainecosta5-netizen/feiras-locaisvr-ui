const path = require('node:path');
const { createDatabase } = require('./database');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'feiras.sqlite');
const db = createDatabase(dbPath);

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all();

console.log(`Banco SQLite criado em: ${dbPath}`);
for (const { name } of tables) {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM "${name}"`).get();
  console.log(`- ${name}: ${row.count} registro(s)`);
}

db.close();
