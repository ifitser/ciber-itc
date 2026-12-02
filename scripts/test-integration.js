const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const port = 33091;
const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'test', DB_DRIVER: 'sqlite', SQLITE_PATH: ':memory:', DB_SEED: 'true' }, stdio: ['ignore', 'pipe', 'pipe'] });
let simulator;
let log = ''; server.stdout.on('data', d => log += d); server.stderr.on('data', d => log += d);
(async () => {
 try {
  let ready = false;
  for (let i = 0; i < 100; i++) { if (server.exitCode !== null) throw new Error(log); try { const r = await fetch('http://127.0.0.1:' + port + '/api/health'); if (r.ok) { ready = true; break; } } catch {} await new Promise(r => setTimeout(r, 100)); }
  if (!ready) throw new Error('Servidor de pruebas no disponible: ' + log);
  simulator = spawn(process.execPath, ['simulator/legacyClients.js'], { env: { ...process.env, SERVER_URL: 'http://127.0.0.1:' + port }, stdio: 'ignore' });
  let online = false;
  for (let i = 0; i < 100; i++) { const j = await (await fetch('http://127.0.0.1:' + port + '/api/computers')).json(); if (j.data.filter(p => p.conectado).length >= 7) { online = true; break; } await new Promise(r => setTimeout(r, 100)); }
  if (!online) throw new Error('No se conectaron los clientes de prueba');
  for (const file of ['test_phase2.js', 'test_phase3.js', 'test_phase4.js']) {
   const code = fs.readFileSync(file, 'utf8').replaceAll('3000', String(port));
   const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: 45000 });
   process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
   if (r.status !== 0 || r.error) throw new Error('Falló ' + file);
  }
 } finally { simulator?.kill(); server.kill(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
