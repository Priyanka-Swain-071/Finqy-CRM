const fs = require('node:fs');
const path = require('node:path');
const { ensureDatabaseExists, createMigrationConnection, query, queryOne, execute, closePool } = require('./db');

async function runMigrations() {
  await ensureDatabaseExists();

  await execute(`
    CREATE TABLE IF NOT EXISTS migrations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      filename VARCHAR(255) NOT NULL UNIQUE,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied = [];
  if (files.length > 0) {
    const conn = await createMigrationConnection();
    try {
      for (const file of files) {
        const exists = await queryOne('SELECT 1 AS ok FROM migrations WHERE filename = ?', [file], conn);
        if (exists) continue;

        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
        await conn.beginTransaction();
        try {
          await query(sql, [], conn);
          await execute('INSERT INTO migrations (filename) VALUES (?)', [file], conn);
          await conn.commit();
        } catch (err) {
          await conn.rollback();
          throw err;
        }
        applied.push(file);
      }
    } finally {
      await conn.end();
    }
  }
  return applied;
}

if (require.main === module) {
  runMigrations()
    .then(async (applied) => {
      console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Database up to date.');
      await closePool();
    })
    .catch(async (err) => {
      console.error('Migration failed:', err.message);
      await closePool();
      process.exit(1);
    });
}

module.exports = { runMigrations };
