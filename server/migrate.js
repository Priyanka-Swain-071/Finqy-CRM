const fs = require('node:fs');
const path = require('node:path');
const { getDb } = require('./db');

function runMigrations(db = getDb()) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const checkStmt = db.prepare('SELECT 1 FROM migrations WHERE filename = ?');
  const insertStmt = db.prepare('INSERT INTO migrations (filename) VALUES (?)');

  const applied = [];
  for (const file of files) {
    const exists = checkStmt.get(file);
    if (exists) continue;

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.exec('BEGIN');
    try {
      db.exec(sql);
      insertStmt.run(file);
      db.exec('COMMIT');
      applied.push(file);
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  return applied;
}

if (require.main === module) {
  const applied = runMigrations();
  console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Database up to date.');
}

module.exports = { runMigrations };

