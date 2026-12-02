const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: process.env.ENV_FILE || path.join(__dirname, '../.env') });
const seedData = require('./seedData');
let pool;
let local;
let driver;
const { AsyncLocalStorage } = require('async_hooks');
const transactionContext = new AsyncLocalStorage();
let queue = Promise.resolve();
async function exclusive(work) {
  const previous = queue;
  let release;
  queue = new Promise(resolve => { release = resolve; });
  await previous;
  try { return await work(); } finally { release(); }
}

async function initDatabase() {
  const production = process.env.NODE_ENV === 'production';
  driver = process.env.DB_DRIVER || (production ? 'mysql' : 'sqlite');
  if (!['mysql', 'sqlite'].includes(driver)) throw new Error('DB_DRIVER debe ser mysql o sqlite');
  if (production && driver !== 'mysql') throw new Error('Producción requiere MySQL');
  const schema = fs.readFileSync(path.join(__dirname, '../models/schema.sql'), 'utf8');
  if (driver === 'sqlite') {
    const { DatabaseSync } = require('node:sqlite');
    const filename = process.env.SQLITE_PATH || path.join(__dirname, '../data/development.sqlite');
    if (filename !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(filename)), { recursive: true });
    local = new DatabaseSync(filename);
    local.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    local.function('NOW', () => new Date().toISOString());
    local.exec(sqliteSchema(schema));
    if (!local.prepare('PRAGMA table_info(computadoras)').all().some(column => column.name === 'deleted_at')) {
      local.exec('ALTER TABLE computadoras ADD COLUMN deleted_at TIMESTAMP NULL DEFAULT NULL');
    }
    local.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)');
    local.prepare('INSERT OR IGNORE INTO schema_migrations(version) VALUES (?)').run('001');
  } else {
    const name = process.env.DB_NAME || 'ciber_control';
    if (!/^[a-zA-Z0-9_]+$/.test(name)) throw new Error('DB_NAME inválido');
    pool = mysql.createPool({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', database: name,
      dateStrings: true, multipleStatements: true, connectionLimit: 10 });
    // La base debe ser creada por el operador, sin privilegios CREATE DATABASE en la aplicación.
    await pool.query(schema.replace(/^CREATE DATABASE[^;]+;|^USE[^;]+;/gm, ''));
    const [computerColumns] = await pool.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'computadoras' AND COLUMN_NAME = 'deleted_at'", [name]);
    if (!computerColumns.length) await pool.query('ALTER TABLE computadoras ADD COLUMN deleted_at TIMESTAMP NULL DEFAULT NULL');
    await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(50) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)');
    const [applied] = await pool.query('SELECT version FROM schema_migrations WHERE version = ?', ['002_integrity']);
    if (!applied.length) {
      await pool.query("ALTER TABLE sesiones_uso MODIFY motivo_fin ENUM('USUARIO','ADMIN_FORZADO','DESCONEXION','TIEMPO_AGOTADO','CIERRE_MASIVO') DEFAULT 'USUARIO'");
      const [keys] = await pool.query("SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'asistencias' AND INDEX_NAME = 'uk_asistencia_dia'", [name]);
      if (!keys.length) await pool.query('ALTER TABLE asistencias ADD UNIQUE KEY uk_asistencia_dia (horario_id, fecha)');
      const [foreignKeys] = await pool.query("SELECT TABLE_NAME, CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = ? AND DELETE_RULE = 'CASCADE'", [name]);
      for (const key of foreignKeys) {
        const [cols] = await pool.query('SELECT COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? ORDER BY ORDINAL_POSITION', [name, key.TABLE_NAME, key.CONSTRAINT_NAME]);
        const quote = value => '\x60' + value.replaceAll('\x60', '\x60\x60') + '\x60';
        await pool.query('ALTER TABLE ' + quote(key.TABLE_NAME) + ' DROP FOREIGN KEY ' + quote(key.CONSTRAINT_NAME) + ', ADD CONSTRAINT ' + quote(key.CONSTRAINT_NAME) + ' FOREIGN KEY (' + cols.map(c => quote(c.COLUMN_NAME)).join(',') + ') REFERENCES ' + quote(cols[0].REFERENCED_TABLE_NAME) + ' (' + cols.map(c => quote(c.REFERENCED_COLUMN_NAME)).join(',') + ') ON DELETE RESTRICT');
      }
      await pool.query('INSERT INTO schema_migrations(version) VALUES (?)', ['002_integrity']);
    }
  }
  if (process.env.DB_SEED === 'true' || (!production && process.env.DB_SEED !== 'false')) await seedDatabase();
  console.log('Base de datos: ' + driver);
}

function sqliteSchema(source) {
  return source.replace(/^--.*$/gm, '').replace(/^CREATE DATABASE[^;]+;|^USE[^;]+;/gm, '')
    .replace(/INT AUTO_INCREMENT PRIMARY KEY/g, 'INTEGER PRIMARY KEY AUTOINCREMENT')
    .replace(/COMMENT '[^']*'/g, '').replace(/ON UPDATE CURRENT_TIMESTAMP/g, '')
    .replace(/^(\s*)(\w+) ENUM\(([^)]+)\)([^,\n]*)/gm, (_, spaces, col, values, rest) => spaces + col + ' TEXT' + rest + ' CHECK (' + col + ' IN (' + values + '))')
    .replace(/UNIQUE KEY \w+ \(([^)]+)\)/g, 'UNIQUE ($1)')
    .replace(/^\s*INDEX \w+ \([^)]+\),?\s*$/gm, '')
    .replace(/,\s*\)/g, '\n)').replace(/ENGINE=InnoDB/g, '');
}

async function execute(sql, params = []) {
  if (pool) { const [rows] = await (transactionContext.getStore()?.connection || pool).query(sql, params); return rows; }
  if (!local) throw new Error('Base de datos sin inicializar');
  const stmt = local.prepare(sql);
  const values = params.map(v => v instanceof Date ? v.toISOString() : (v === undefined ? null : v));
  if (/^\s*SELECT/i.test(sql)) return stmt.all(...values).map(row => ({ ...row }));
  const result = stmt.run(...values);
  return { insertId: Number(result.lastInsertRowid), affectedRows: Number(result.changes) };
}

async function query(sql, params = []) {
  if (transactionContext.getStore() || pool) return execute(sql, params);
  return exclusive(() => execute(sql, params));
}
async function transaction(work) {
  return exclusive(async () => {
    const connection = pool ? await pool.getConnection() : null;
    try {
      if (connection) await connection.beginTransaction(); else local.exec('BEGIN IMMEDIATE');
      const result = await transactionContext.run({ connection }, work);
      if (connection) await connection.commit(); else local.exec('COMMIT');
      return result;
    } catch (error) {
      if (connection) await connection.rollback(); else local.exec('ROLLBACK');
      throw error;
    } finally { connection?.release(); }
  });
}

async function seedDatabase() {
  const tables = [
    ['laboratorios','id',seedData.laboratorios], ['alumnos','numero_control',seedData.alumnos.map(a => ({...a, activo: 1}))],
    ['profesores','id',seedData.profesores], ['materias','id',seedData.materias], ['horarios','id',seedData.horarios],
    ['computadoras','mac_address',seedData.computadoras]
  ];
  // Una siembra incompleta se puede reanudar: nunca sobrescribe registros existentes.
  for (const [table, key, rows] of tables) for (const row of rows) {
    const existing = await query('SELECT * FROM ' + table + ' WHERE ' + key + ' = ?', [row[key]]);
    if (existing.length) continue;
    const fields = Object.keys(row);
    await query('INSERT INTO ' + table + ' (' + fields.join(',') + ') VALUES (' + fields.map(() => '?').join(',') + ')', Object.values(row));
  }
}
async function close() { if (pool) { await pool.end(); pool = null; } if (local) { local.close(); local = null; } }
module.exports = { initDatabase, query, transaction, close, seedDatabase, isFallback: () => false, getDriver: () => driver };
