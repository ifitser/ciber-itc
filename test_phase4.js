/**
 * test_phase4.js - Suite de Pruebas Automatizadas para la Fase 4 de CIBER 2.0
 * Panel del Administrador y Portal Web de Auditoría Avanzada
 *
 * Ejecutar: npm run test:phase4
 */

const http = require('http');

const BASE_URL = 'http://localhost:3000';
let passCount = 0;
let failCount = 0;
const results = [];

// ──────────────────────────────────────────────────────────────────────────────
// Helpers de petición HTTP
// ──────────────────────────────────────────────────────────────────────────────
function request(method, path, body = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port: 3000,
      path,
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => (data += chunk));
      res.on('end', () => {
        if (path.endsWith('/csv')) {
          resolve({ status: res.statusCode, text: data, headers: res.headers });
        } else {
          try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
          catch (e) { resolve({ status: res.statusCode, body: data }); }
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function get(path)            { return request('GET', path); }
function post(path, body)     { return request('POST', path, body); }
function del(path)            { return request('DELETE', path); }

// ──────────────────────────────────────────────────────────────────────────────
// Framework de pruebas mínimo
// ──────────────────────────────────────────────────────────────────────────────
async function test(name, fn) {
  try {
    await fn();
    passCount++;
    results.push({ no: passCount + failCount, name, status: '✅ PASÓ' });
    console.log(`  ✅  ${name}`);
  } catch (err) {
    failCount++;
    results.push({ no: passCount + failCount, name, status: `❌ FALLÓ: ${err.message}` });
    console.log(`  ❌  ${name}\n       → ${err.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

// ──────────────────────────────────────────────────────────────────────────────
// Suite de pruebas
// ──────────────────────────────────────────────────────────────────────────────
async function runTests() {
  console.log('\n══════════════════════════════════════════════════════════════════');
  console.log('  CIBER 2.0 — Suite de Pruebas Fase 4: Auditoría Avanzada y Acciones Masivas');
  console.log('══════════════════════════════════════════════════════════════════\n');

  // ─── 1. Estadísticas globales analíticas (KPIs avanzados) ────────────────
  await test('1. Estadísticas globales analíticas (GET /api/auditoria/stats)', async () => {
    const res = await get('/api/auditoria/stats');
    assert(res.status === 200, `Status HTTP inesperado: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    const s = res.body.stats;
    assert(s !== undefined, 'stats no debe ser undefined');
    assert('total_sesiones_historicas' in s, 'Falta KPI: total_sesiones_historicas');
    assert('horas_totales_historicas' in s, 'Falta KPI: horas_totales_historicas');
    assert('alumnos_unicos_atendidos' in s, 'Falta KPI: alumnos_unicos_atendidos');
    assert('promedio_sesion_minutos' in s, 'Falta KPI: promedio_sesion_minutos');
    assert('tasa_uso_computadoras' in s, 'Falta KPI: tasa_uso_computadoras');
    console.log(`       → Total sesiones: ${s.total_sesiones_historicas} | Horas: ${s.horas_totales_historicas} h | Alumnos únicos: ${s.alumnos_unicos_atendidos}`);
  });

  // ─── 2. Búsqueda de sesiones por No. Control ─────────────────────────────
  await test('2. Búsqueda de sesiones por Número de Control', async () => {
    const res = await get('/api/auditoria/sessions?numero_control=21210001');
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    assert(Array.isArray(res.body.data), 'data debe ser arreglo');
    const allMatch = res.body.data.every(s => s.numero_control.includes('21210001'));
    assert(allMatch, 'Todos los resultados deben incluir el número de control buscado');
    console.log(`       → ${res.body.total} sesión(es) encontradas para 21210001`);
  });

  // ─── 3. Filtrado por Dirección MAC ───────────────────────────────────────
  await test('3. Filtrado de sesiones por Dirección MAC', async () => {
    const res = await get('/api/auditoria/sessions?mac_address=01:01');
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    assert(Array.isArray(res.body.data), 'data debe ser arreglo');
    console.log(`       → ${res.body.total} sesión(es) encontradas para MAC *01:01*`);
  });

  // ─── 4. Filtrado por Laboratorio ─────────────────────────────────────────
  await test('4. Filtrado de sesiones por Laboratorio (lab 1)', async () => {
    const res = await get('/api/auditoria/sessions?laboratorio_id=1');
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    const allLab1 = res.body.data.every(s => s.laboratorio_id === 1);
    assert(allLab1, 'Todos los registros deben ser del Laboratorio 1');
    console.log(`       → ${res.body.total} sesión(es) del Laboratorio 1`);
  });

  // ─── 5. Filtrado por rango de fechas ─────────────────────────────────────
  await test('5. Filtrado de sesiones por rango de fechas (fecha_inicio / fecha_fin)', async () => {
    const today = new Date().toISOString().split('T')[0];
    const res = await get(`/api/auditoria/sessions?fecha_inicio=2020-01-01&fecha_fin=${today}`);
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    assert(Array.isArray(res.body.data), 'data debe ser arreglo');
    console.log(`       → ${res.body.total} sesión(es) entre 2020-01-01 y ${today}`);
  });

  // ─── 6. Filtrado por estado (finalizadas) ────────────────────────────────
  await test('6. Filtrado de sesiones por estado "finalizadas"', async () => {
    const res = await get('/api/auditoria/sessions?estado=finalizadas');
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    const allFinished = res.body.data.every(s => !s.en_curso);
    assert(allFinished, 'Todas las sesiones deben estar finalizadas (en_curso = false)');
    console.log(`       → ${res.body.total} sesión(es) finalizadas`);
  });

  // ─── 7. Exportación CSV de sesiones ──────────────────────────────────────
  await test('7. Exportación de sesiones a CSV (formato y cabeceras)', async () => {
    const res = await get('/api/auditoria/export/csv');
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.headers['content-type']?.includes('text/csv'), 'Content-Type debe ser text/csv');
    assert(res.text.includes('Numero_Control'), 'CSV debe contener columna Numero_Control');
    assert(res.text.includes('Alumno'), 'CSV debe contener columna Alumno');
    assert(res.text.includes('MAC_Address'), 'CSV debe contener columna MAC_Address');
    console.log(`       → CSV generado: ${res.text.split('\n').length - 1} registros (incluyendo cabecera)`);
  });

  // ─── 8. Exportación CSV de asistencia docente ────────────────────────────
  await test('8. Exportación de asistencia docente a CSV (Fase 4)', async () => {
    const res = await get('/api/auditoria/export/attendance/csv');
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.headers['content-type']?.includes('text/csv'), 'Content-Type debe ser text/csv');
    assert(res.text.includes('Profesor'), 'CSV debe contener columna Profesor');
    assert(res.text.includes('Estado'), 'CSV debe contener columna Estado');
    assert(res.text.includes('Asignatura'), 'CSV debe contener columna Asignatura');
    console.log(`       → CSV de asistencia generado: ${res.text.split('\n').length - 1} registros`);
  });

  // ─── 9. Desbloqueo individual por MAC ────────────────────────────────────
  await test('9. Desbloqueo remoto individual por MAC', async () => {
    const mac = '00:1A:2B:01:01:01';
    const res = await post(`/api/computers/${mac}/unlock`);
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    console.log(`       → ${res.body.message}`);
  });

  // ─── 10. Bloqueo forzado individual por MAC ───────────────────────────────
  await test('10. Bloqueo forzado individual por MAC', async () => {
    const mac = '00:1A:2B:01:01:01';
    const res = await post(`/api/computers/${mac}/lock`);
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    console.log(`       → ${res.body.message}`);
  });

  // ─── 11. Mensaje individual a PC por MAC ──────────────────────────────────
  await test('11. Envío de mensaje individual por MAC (POST /api/computers/:mac/message)', async () => {
    const mac = '00:1A:2B:01:01:01';
    const res = await post(`/api/computers/${mac}/message`, { message: 'Prueba Fase 4: mensaje individual' });
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    console.log(`       → ${res.body.message}`);
  });

  // ─── 12. Bloqueo masivo de laboratorio (Fase 4) ───────────────────────────
  await test('12. Bloqueo masivo de Laboratorio 1 (POST /api/computers/batch/lock)', async () => {
    const res = await post('/api/computers/batch/lock', { laboratorio_id: 1 });
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    assert(typeof res.body.count === 'number', 'count debe ser numérico');
    assert(res.body.count > 0, 'Al menos 1 PC debe haberse bloqueado');
    console.log(`       → ${res.body.count} PC(s) bloqueadas. ${res.body.message}`);
  });

  // ─── 13. Mensajería masiva a laboratorio (Fase 4) ─────────────────────────
  await test('13. Mensajería masiva al Laboratorio 2 (POST /api/computers/batch/message)', async () => {
    const res = await post('/api/computers/batch/message', {
      laboratorio_id: 2,
      message: 'Prueba Fase 4: el laboratorio cerrará en 10 minutos.'
    });
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    assert(typeof res.body.count === 'number', 'count debe ser numérico');
    console.log(`       → Mensaje enviado a ${res.body.count} PC(s). ${res.body.message}`);
  });

  // ─── 14. Mensaje masivo global sin laboratorio_id ─────────────────────────
  await test('14. Mensajería global (sin laboratorio_id = todos los labs)', async () => {
    const res = await post('/api/computers/batch/message', {
      message: 'Aviso global: cierre inminente de laboratorios.'
    });
    assert(res.status === 200, `Status: ${res.status}`);
    assert(res.body.success, 'success debe ser true');
    console.log(`       → Mensaje enviado globalmente a ${res.body.count} PC(s).`);
  });

  // ─── 15. Validación: mensaje masivo vacío (debe rechazarse 400) ────────────
  await test('15. Rechazo de mensaje masivo vacío (debe retornar 400)', async () => {
    const res = await post('/api/computers/batch/message', { message: '' });
    assert(res.status === 400, `Status esperado 400, recibido: ${res.status}`);
    assert(!res.body.success, 'success debe ser false');
    console.log(`       → Error correcto: ${res.body.message}`);
  });

  // ─── Resumen final ────────────────────────────────────────────────────────
  const total = passCount + failCount;
  console.log('\n══════════════════════════════════════════════════════════════════');
  console.log(`  Resultado Final: ${passCount}/${total} pruebas pasaron`);
  if (failCount === 0) {
    console.log('  🎉 ¡TODAS LAS PRUEBAS DE FASE 4 PASARON CON ÉXITO!');
  } else {
    console.log(`  ⚠️  ${failCount} prueba(s) fallaron. Revisa el servidor.`);
  }
  console.log('══════════════════════════════════════════════════════════════════\n');

  if (failCount > 0) process.exit(1);
}

runTests().catch(err => {
  console.error('Error fatal en la suite de pruebas:', err);
  process.exit(1);
});
