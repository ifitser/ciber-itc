const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const ExcelJS = require('../server/node_modules/exceljs');
const serverRequire = require('node:module').createRequire(require('node:path').join(__dirname, '../server/package.json'));
const { parse } = serverRequire('csv-parse/sync');
const { io } = require('socket.io-client');
const root = require('node:path').join(__dirname, '..');

test('archivos de directorios y sincronización del fondo', { timeout: 40000 }, async t => {
  const server = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...process.env, NODE_ENV: 'test', DB_DRIVER: 'sqlite', SQLITE_PATH: ':memory:', PORT: '33102', HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; server.stdout.on('data', d => log += d); server.stderr.on('data', d => log += d);
  const base = 'http://127.0.0.1:33102';
  const socket = io(base, { autoConnect: false, reconnection: false });
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/health')).ok) { ready = true; break; } } catch {} await new Promise(r => setTimeout(r, 100)); }
    assert.ok(ready, log);
    const upload = (kind, body, filename, preview = false) => fetch(`${base}/api/directory/${kind}/import${preview ? '?preview=1' : ''}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(filename) }, body });
    await t.test('CSV válido, ceros iniciales, comillas, vista previa y duplicados', async () => {
      const csv = '\uFEFFnumero_control,nombre,carrera,semestre,activo\r\n000001,"Pérez, \"\"Ana\"\"",Sistemas,2,1';
      const preview = await (await upload('alumnos', csv, 'alumnos.csv', true)).json();
      assert.equal(preview.total, 1);
      assert.equal((await (await fetch(base + '/api/auth/students')).json()).data.some(r => r.numero_control === '000001'), false);
      assert.equal((await (await upload('alumnos', csv, 'alumnos.csv')).json()).inserted, 1);
      assert.equal((await (await upload('alumnos', csv, 'alumnos.csv')).json()).skipped, 1);
      const data = parse(await (await fetch(base + '/api/directory/alumnos/export?format=csv')).text(), { columns: true, bom: true });
      assert.equal(data.find(r => r.numero_control === '000001').nombre, 'Pérez, "Ana"');
    });
    await t.test('Excel docente y exportación reimportable en ambos directorios', async () => {
      const wb = new ExcelJS.Workbook(); const sh = wb.addWorksheet('Profesores');
      sh.addRows([['clave_empleado', 'nombre', 'correo', 'telefono', 'activo'], ['DOC-NEW', 'Profesora Ñ', 'profe@example.com', '001234', 1]]);
      const result = await (await upload('profesores', await wb.xlsx.writeBuffer(), 'docentes.xlsx')).json();
      assert.equal(result.inserted, 1, JSON.stringify(result));
      for (const kind of ['alumnos', 'profesores']) {
        const bytes = Buffer.from(await (await fetch(`${base}/api/directory/${kind}/export?format=xlsx`)).arrayBuffer());
        const output = new ExcelJS.Workbook(); await output.xlsx.load(bytes);
        assert.ok(output.worksheets[0].rowCount > 1);
        const imported = await (await upload(kind, bytes, 'directorio.xlsx')).json();
        assert.equal(imported.inserted, 0); assert.ok(imported.skipped > 0);
        const csv = await (await fetch(`${base}/api/directory/${kind}/export?format=csv`)).text();
        assert.equal((await (await upload(kind, csv, 'directorio.csv')).json()).inserted, 0);
      }
    });
    await t.test('rechazo completo de archivos inválidos y fórmulas', async () => {
      const bad = await upload('alumnos', 'numero_control,nombre\n000099,Valido\n000100,', 'invalid.csv');
      assert.equal(bad.status, 422);
      assert.equal((await bad.json()).errors[0].fila, 3);
      assert.equal((await (await fetch(base + '/api/auth/students')).json()).data.some(r => r.numero_control === '000099'), false);
      assert.equal((await upload('alumnos', 'nombre\nAna', 'missing.csv')).status, 400);
      assert.equal((await upload('alumnos', 'nada', 'legacy.xls')).status, 400);
      const wb = new ExcelJS.Workbook(); const sh = wb.addWorksheet('Alumnos');
      sh.addRows([['numero_control', 'nombre'], ['000002', { formula: '1+1', result: 2 }]]);
      assert.equal((await upload('alumnos', await wb.xlsx.writeBuffer(), 'formula.xlsx')).status, 400);
    });
    await t.test('transacciones revierten escrituras ante errores', async () => {
      const db = require('../server/config/db');
      const saved = { ...process.env };
      process.env.DB_DRIVER = 'sqlite'; process.env.SQLITE_PATH = ':memory:'; process.env.DB_SEED = 'false';
      try {
        await db.initDatabase();
        await assert.rejects(db.transaction(async () => {
          await db.query('INSERT INTO alumnos (numero_control,nombre) VALUES (?,?)', ['ROLLBACK', 'Temporal']);
          await db.query('INSERT INTO alumnos (numero_control,nombre) VALUES (?,?)', ['ROLLBACK', 'Duplicado']);
        }));
        assert.equal((await db.query('SELECT * FROM alumnos')).length, 0);
      } finally { await db.close(); process.env = saved; }
    });
    await t.test('edición de alumnos, maestros, materias y equipos conserva identificadores y relaciones', async () => {
      const put = (kind, id, body) => fetch(`${base}/api/edit/${kind}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const student = { nombre: 'Alumno editado', carrera: 'Nueva carrera', semestre: 4, activo: 0 };
      assert.equal((await put('alumnos', '21210001', student)).status, 200);
      const students = (await (await fetch(base + '/api/auth/students')).json()).data;
      assert.equal(students.find(s => s.numero_control === '21210001').activo, 0);
      assert.equal((await put('alumnos', '21210001', { ...student, numero_control: 'CAMBIO' })).status, 400);
      assert.equal((await put('alumnos', '21210001', { ...student, semestre: 0 })).status, 400);
      assert.equal((await put('alumnos', 'NO-EXISTE', student)).status, 404);
      const teacher = { clave_empleado: 'DOC-EDIT', nombre: 'Maestro editado', correo: 'edit@example.com', telefono: '00123', activo: 1 };
      assert.equal((await put('profesores', 3, teacher)).status, 200);
      assert.equal((await put('profesores', 3, { ...teacher, clave_empleado: 'DOC-101' })).status, 409);
      assert.equal((await put('profesores', 3, { ...teacher, correo: 'invalido' })).status, 400);
      assert.equal((await put('materias', 2, { clave: 'EDIT-2', nombre: 'Materia editada', creditos: 7 })).status, 200);
      assert.equal((await put('materias', 2, { clave: 'ISC-501', nombre: 'Duplicada', creditos: 7 })).status, 409);
      assert.equal((await put('computadoras', 1, { nombre_equipo: 'LAB6-PC99', laboratorio_id: 6 })).status, 200);
      assert.equal((await put('computadoras', 1, { nombre_equipo: 'Mal', laboratorio_id: 999 })).status, 400);
      assert.equal((await put('computadoras', 1, { nombre_equipo: 'Mal', laboratorio_id: 1, mac_address: 'OTRA' })).status, 400);
      const pc = (await (await fetch(base + '/api/computers')).json()).data.find(r => r.id === 1);
      assert.equal(pc.nombre_equipo, 'LAB6-PC99'); assert.equal(pc.laboratorio_id, 6); assert.equal(pc.mac_address, '00:1A:2B:01:01:01');
      const schedules = (await (await fetch(base + '/api/horarios')).json()).data;
      const original = schedules.find(h => h.id === 1);
      assert.equal(original.profesor_nombre, teacher.nombre); assert.equal(original.materia_nombre, 'Materia editada');
      // Guardar sin cambios no debe colisionar con el propio horario.
      assert.equal((await put('horarios', 1, original)).status, 200);
      assert.equal((await put('horarios', 1, { ...original, hora_fin: '07:00' })).status, 400);
      assert.equal((await put('horarios', 1, { ...original, dia_semana: 9 })).status, 400);
      assert.equal((await put('horarios', 1, { ...original, profesor_id: 999 })).status, 400);
      assert.equal((await put('horarios', 1, { ...original, hora_fin: '11:00' })).status, 409);
      // Laboratorio libre, pero el docente ya ocupa otro laboratorio: rechazo específico.
      const teacherConflict = await put('horarios', 1, { ...original, laboratorio_id: 2, hora_inicio: '08:00', hora_fin: '10:00', dia_semana: 6, profesor_id: 3 });
      assert.equal(teacherConflict.status, 409); assert.match((await teacherConflict.json()).message, /profesor/);
      const changed = { ...original, dia_semana: 6, hora_inicio: '14:30', hora_fin: '15:30', profesor_id: 5, grupo: 'EDITADO' };
      assert.equal((await put('horarios', 1, changed)).status, 200);
      const after = (await (await fetch(base + '/api/horarios')).json()).data.find(h => h.id === 1);
      assert.equal(after.grupo, 'EDITADO'); assert.equal(after.hora_inicio, '14:30:00');
      assert.equal((await put('horarios', 99999, changed)).status, 404);
    });
    await t.test('asistencia desde horarios: consulta, actualización, fechas y docente correctos', async () => {
      // El horario 1 fue trasladado al sábado por la prueba de edición.
      const body = { horario_id: 1, profesor_id: 5, fecha: '2026-11-07', estado: 'PRESENTE', observaciones: 'Desde el calendario', origen_registro: 'WEB' };
      const mark = value => fetch(base + '/api/asistencias/mark', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
      const record = async () => (await (await fetch(base + '/api/asistencias/record?horario_id=1&fecha=2026-11-07')).json()).data;
      assert.equal(await record(), null);
      const created = await (await mark(body)).json(); assert.equal(created.success, true);
      assert.equal((await record()).estado, 'PRESENTE');
      await mark({ ...body, estado: 'RETARDO', observaciones: 'Corrección' });
      const updated = await record(); assert.equal(updated.estado, 'RETARDO'); assert.equal(updated.id, created.data.id); assert.equal(updated.observaciones, 'Corrección');
      await Promise.all([mark({ ...body, estado: 'FALTA' }), mark({ ...body, estado: 'JUSTIFICADO' })]);
      const history = (await (await fetch(base + '/api/asistencias/history?fecha_inicio=2026-11-07&fecha_fin=2026-11-07')).json()).data;
      assert.equal(history.filter(a => a.horario_id === 1).length, 1);
      for (const patch of [{ fecha: '2026-11-04' }, { fecha: '2026-02-30' }, { profesor_id: 3 }, { horario_id: 99999 }, { estado: 'OTRO' }, { observaciones: 'X'.repeat(2001) }]) {
        assert.ok((await mark({ ...body, ...patch })).status >= 400);
      }
      const today = (await (await fetch(base + '/api/asistencias/today?fecha=2026-11-07')).json()).data.find(h => h.horario_id === 1);
      assert.equal(today.asistencia.id, created.data.id);
    });
    await t.test('presencia real: cierre, reconexión, duplicados y órdenes a equipos desconectados', async () => {
      const clients = [];
      const mac = '00:1A:2B:01:01:01';
      const pc = async () => (await (await fetch(base + '/api/computers')).json()).data.find(p => p.mac_address === mac);
      const waitState = async state => {
        for (let i = 0; i < 100; i++) { if ((await pc()).estado === state) return; await new Promise(r => setTimeout(r, 30)); }
        assert.equal((await pc()).estado, state);
      };
      const connect = async () => {
        const client = io(base, { autoConnect: false, reconnection: false, forceNew: true }); clients.push(client);
        const initialized = new Promise((resolve, reject) => { client.once('client:init_state', resolve); client.once('client:error', reject); });
        client.once('connect', () => client.emit('client:handshake', { mac_address: mac })); client.connect();
        await initialized; return client;
      };
      const post = (route, body = {}) => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      try {
        assert.equal((await pc()).estado, 'DESCONECTADA');
        let first = await connect(); await waitState('BLOQUEADA');
        assert.equal((await fetch(base + '/api/computers/' + mac, { method: 'DELETE' })).status, 409);
        first.disconnect(); await waitState('DESCONECTADA');
        assert.equal((await post(`/api/computers/${mac}/unlock`)).status, 409);
        assert.equal((await post(`/api/computers/${mac}/message`, { message: 'Aviso' })).status, 409);
        await post('/api/computers/batch/lock'); await waitState('DESCONECTADA');
        first = await connect(); await waitState('BLOQUEADA');
        const second = await connect(); await waitState('BLOQUEADA');
        await new Promise(r => setTimeout(r, 100));
        assert.equal(first.connected, false); assert.equal(second.connected, true);
        assert.equal((await pc()).conectado, true);
        assert.equal((await post('/api/sessions/start', { mac_address: mac, numero_control: '21210002' })).status, 200);
        await waitState('EN_USO');
        second.disconnect(); await waitState('DESCONECTADA');
        assert.equal((await fetch(base + '/api/computers/' + mac, { method: 'DELETE' })).status, 409);
        const stats = (await (await fetch(base + '/api/auditoria/stats')).json()).stats;
        assert.equal(stats.computadoras_en_uso, 0); assert.equal(stats.computadoras_bloqueadas, 0);
        const third = await connect(); await waitState('EN_USO');
        await post('/api/sessions/end', { mac_address: mac }); await waitState('BLOQUEADA');
        third.disconnect(); await waitState('DESCONECTADA');
      } finally { clients.forEach(c => c.disconnect()); }
    });
    await t.test('eliminar equipos conserva historial y evita su reaparición', async () => {
      const mac = '00:1A:2B:01:01:01';
      const historyBefore = (await (await fetch(base + '/api/auditoria/sessions')).json()).data.filter(s => s.mac_address === mac);
      assert.ok(historyBefore.length > 0);
      const deleted = await fetch(base + '/api/computers/' + mac, { method: 'DELETE' });
      assert.equal(deleted.status, 200);
      assert.equal((await (await fetch(base + '/api/computers')).json()).data.some(p => p.mac_address === mac), false);
      assert.equal((await fetch(base + '/api/computers/' + mac)).status, 404);
      assert.equal((await fetch(base + '/api/computers/' + mac, { method: 'DELETE' })).status, 404);
      const historyAfter = (await (await fetch(base + '/api/auditoria/sessions')).json()).data.filter(s => s.mac_address === mac);
      assert.equal(historyAfter.length, historyBefore.length);
      const registered = await fetch(base + '/api/computers/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mac_address: mac }) });
      assert.equal(registered.status, 409);
      const removedClient = io(base, { reconnection: false, autoConnect: false });
      try {
        const rejected = new Promise(resolve => removedClient.once('client:error', resolve));
        removedClient.once('connect', () => removedClient.emit('client:handshake', { mac_address: mac })); removedClient.connect();
        assert.match((await rejected).message, /eliminado/);
      } finally { removedClient.disconnect(); }
      assert.equal((await (await fetch(base + '/api/auditoria/stats')).json()).stats.total_computadoras, 12);
    });
    await t.test('imagen predeterminada, actualización en vivo y rechazo de archivos falsos', async () => {
      await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); socket.connect(); });
      const image = fs.readFileSync(root + '/server/public/assets/lockscreen-default.png');
      assert.deepEqual(Buffer.from(await (await fetch(base + '/api/settings/wallpaper/image')).arrayBuffer()), image);
      const event = new Promise(resolve => socket.once('settings:wallpaper', resolve));
      const response = await fetch(base + '/api/settings/wallpaper', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: image });
      const result = await response.json(); assert.equal(result.success, true);
      assert.equal((await event).url, result.url);
      assert.deepEqual(Buffer.from(await (await fetch(base + result.url)).arrayBuffer()), image);
      assert.equal((await fetch(base + '/api/settings/wallpaper', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: '<html>falso</html>' })).status, 400);
      assert.equal((await fetch(base + '/api/settings/wallpaper', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: Buffer.alloc(6 * 1024 * 1024) })).status, 413);
    });
  } finally { socket.disconnect(); server.kill(); }
});
