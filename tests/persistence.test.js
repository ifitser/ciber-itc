const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ciber-db-'));
process.env.NODE_ENV = 'test';
process.env.DB_DRIVER = 'sqlite';
process.env.SQLITE_PATH = path.join(folder, 'test.sqlite');
process.env.DB_SEED = 'true';
const db = require('../server/config/db');

test('persistencia, integridad y recuperación de la base local', async () => {
  try {
    await db.initDatabase();
    assert.equal((await db.query('SELECT * FROM laboratorios')).length, 6);
    await db.seedDatabase();
    assert.equal((await db.query('SELECT * FROM computadoras')).length, 13);
    assert.equal((await db.query('SELECT * FROM alumnos WHERE activo = ?', [1])).length, 8);
    assert.equal((await db.query('SELECT * FROM laboratorios WHERE id = ?', [4]))[0].id, 4);
    assert.equal((await db.query('SELECT * FROM sesiones_uso WHERE hora_fin IS NULL')).length, 0);
    const a = await db.query('INSERT INTO sesiones_uso (computadora_id, numero_control) VALUES (?, ?)', [1, '21210001']);
    const b = await db.query('INSERT INTO sesiones_uso (computadora_id, numero_control) VALUES (?, ?)', [2, '21210002']);
    await db.query('UPDATE sesiones_uso SET hora_fin = NOW(), motivo_fin = ? WHERE computadora_id = ? AND hora_fin IS NULL', ['CIERRE_MASIVO', 2]);
    assert.equal((await db.query('SELECT * FROM sesiones_uso WHERE id = ?', [b.insertId]))[0].motivo_fin, 'CIERRE_MASIVO');
    assert.equal((await db.query('SELECT * FROM sesiones_uso WHERE hora_fin IS NULL'))[0].id, a.insertId);
    await db.query('UPDATE computadoras SET estado = ? WHERE id = ?', ['EN_USO', 1]);
    assert.equal((await db.query('SELECT * FROM computadoras WHERE id = ?', [1]))[0].estado, 'EN_USO');
    await assert.rejects(db.query('DELETE FROM alumnos WHERE numero_control = ?', ['21210001']));
    await assert.rejects(db.query('DELETE FROM profesores WHERE id = ?', [3]));
    const params = [1, 3, '2026-10-29', '08:00:00', 'PRESENTE'];
    const insert = 'INSERT INTO asistencias (horario_id, profesor_id, fecha, hora_registro, estado) VALUES (?, ?, ?, ?, ?)';
    await db.query(insert, params);
    await assert.rejects(db.query(insert, params));
    await assert.rejects(db.query(insert, [2, 3, '2026-10-29', '08:00:00', 'INVENTADO']));
    await assert.rejects(db.query('UPDATE tabla_inexistente SET id = 1'));
    await db.close();
    await db.initDatabase();
    assert.equal((await db.query('SELECT * FROM sesiones_uso')).length, 2);
    assert.equal((await db.query('SELECT * FROM asistencias')).length, 1);
    await db.query('UPDATE computadoras SET deleted_at = NOW() WHERE id = ?', [1]);
    await db.close();
    await db.initDatabase();
    assert.ok((await db.query('SELECT * FROM computadoras WHERE id = ?', [1]))[0].deleted_at);
    assert.equal((await db.query('SELECT * FROM sesiones_uso')).length, 2);
  } finally { await db.close(); fs.rmSync(folder, { recursive: true, force: true }); }
});

test('producción rechaza SQLite sin cambiar a un almacén temporal', () => {
  const r = spawnSync(process.execPath, ['server/index.js'], { env: { ...process.env, NODE_ENV: 'production', DB_DRIVER: 'sqlite' }, encoding: 'utf8', timeout: 10000 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Producción requiere MySQL/);
});

test('MySQL inaccesible termina con error sin fallback', () => {
  const r = spawnSync(process.execPath, ['server/index.js'], { env: { ...process.env, NODE_ENV: 'production', DB_DRIVER: 'mysql', DB_HOST: '127.0.0.1', DB_PORT: '1' }, encoding: 'utf8', timeout: 10000 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Error fatal/);
});
