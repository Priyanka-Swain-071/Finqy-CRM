require('dotenv').config({ quiet: true });
const mysql = require('mysql2/promise');

const dbConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'admin_panel_angular19',
};

let pool = null;

async function ensureDatabaseExists(dbName = dbConfig.database) {
  const conn = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    allowPublicKeyRetrieval: true,
  });
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await conn.end();
  }
}

function getPool(dbName = dbConfig.database) {
  if (!pool) {
    pool = mysql.createPool({
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      password: dbConfig.password,
      database: dbName,
      allowPublicKeyRetrieval: true,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      multipleStatements: false,
      dateStrings: true,
    });
  }
  return pool;
}

async function createMigrationConnection(dbName = dbConfig.database) {
  return mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    database: dbName,
    allowPublicKeyRetrieval: true,
    multipleStatements: true,
    dateStrings: true,
  });
}

async function query(sql, params = [], conn = null) {
  const runner = conn || getPool();
  const [rows] = await runner.query(sql, params);
  return rows;
}

async function queryOne(sql, params = [], conn = null) {
  const rows = await query(sql, params, conn);
  return rows[0] || null;
}

async function execute(sql, params = [], conn = null) {
  const runner = conn || getPool();
  const [result] = await runner.query(sql, params);
  return result;
}

async function withTransaction(fn) {
  const conn = await getPool().getConnection();
  await conn.beginTransaction();
  try {
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  dbConfig,
  ensureDatabaseExists,
  getPool,
  createMigrationConnection,
  query,
  queryOne,
  execute,
  withTransaction,
  closePool,
};
