const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const createTransport = require('../client/utils/phpTransport');

test('cliente Electron: órdenes reales del servidor PHP, acuses y desconexión', { timeout: 30000 }, async () => {
  const root = path.resolve(__dirname, '..');
  const php = process.env.PHP_BINARY || (process.platform === 'win32' ? path.join(root, '.runtime/php/php.exe') : 'php');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ciber-transport-'));
  const port = 33111; const base = `http://127.0.0.1:${port}`;
  const server = spawn(php, ['-S', `127.0.0.1:${port}`, '-t', 'server-php/public', 'server-php/router.php'], { cwd: root, env: { ...process.env, APP_ENV: 'test', DB_DRIVER: 'sqlite', DB_SEED: 'true', SQLITE_PATH: path.join(dir, 'test.sqlite') }, stdio: ['ignore', 'ignore', 'ignore'] });
  let client, replaced;
  const mac = '00:1A:2B:01:01:01';
  const post = async (url, data) => { const r = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); return r.json(); };
  const wait = async condition => { for (let i = 0; i < 100; i++) { if (await condition()) return; await new Promise(r => setTimeout(r, 50)); } assert.fail('Timeout'); };
  const start = () => {
    const socket = createTransport(base, { pollInterval: 50 });
    const ready = new Promise(resolve => socket.once('client:init_state', resolve));
    socket.on('connect', () => socket.emit('client:handshake', { mac_address: mac, hostname: 'PC real PHP', lab_id: 1 }));
    return { socket, ready };
  };
  try {
    await wait(async () => { try { return (await fetch(base + '/api/health')).ok; } catch { return false; } });
    let started = start(); client = started.socket;
    assert.equal((await started.ready).locked, true);
    const orders = []; client.on('lock:set', data => orders.push(data));
    assert.equal((await post(`/api/computers/${mac}/unlock`, {})).success, true);
    await wait(() => orders.length === 1);
    assert.equal(orders[0].locked, false);
    assert.equal((await post(`/api/computers/${mac}/lock`, {})).success, true);
    await wait(() => orders.length === 2); assert.equal(orders[1].locked, true);
    const message = new Promise(resolve => client.once('client:alert', resolve));
    await post(`/api/computers/${mac}/message`, { message: 'Aviso PHP a Electron' });
    assert.equal((await message).message, 'Aviso PHP a Electron');
    await new Promise(r => setTimeout(r, 250)); assert.equal(orders.length, 2, 'las órdenes confirmadas no se repiten');
    started = start(); replaced = started.socket; await started.ready;
    await wait(() => client.stopped); assert.equal(client.connected, false, 'conexión antigua revocada');
    assert.equal((await (await fetch(base + `/api/computers/${mac}`)).json()).data.conectado, true);
    await replaced.disconnect();
    assert.equal((await (await fetch(base + `/api/computers/${mac}`)).json()).data.estado, 'DESCONECTADA');
  } finally {
    await client?.disconnect(); await replaced?.disconnect();
    server.kill(); await new Promise(resolve => server.exitCode !== null ? resolve() : server.once('exit', resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
