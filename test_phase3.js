/**
 * SUITE DE PRUEBAS AUTOMATIZADAS - FASE 3 CIBER 2.0
 * Módulo de Horarios (6 Labs, 08:00 a 22:00 hrs) y Asistencia Docente en Tiempo Real
 */

const io = require('socket.io-client');

const SERVER_URL = 'http://localhost:3000';

async function runPhase3Tests() {
  console.log('╔════════════════════════════════════════════════════════════════════╗');
  console.log('║   🧪 SUITE DE PRUEBAS AUTOMATIZADAS - FASE 3 CIBER 2.0             ║');
  console.log('║   Módulo de Horarios (6 Labs 08-22h) y Asistencia Docente en Vivo ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝\n');

  let passed = 0;
  let failed = 0;

  function assert(name, condition, extra = '') {
    if (condition) {
      console.log(`  ✅ [PASÓ] ${name} ${extra}`);
      passed++;
    } else {
      console.error(`  ❌ [FALLÓ] ${name} ${extra}`);
      failed++;
    }
  }

  // 1. Healthcheck del Servidor
  console.log('1. Verificación del Servidor Central:');
  try {
    const resHealth = await fetch(`${SERVER_URL}/api/health`);
    const dataHealth = await resHealth.json();
    assert('Servidor en línea y respondiendo', dataHealth.status === 'online', `(BD: ${dataHealth.database})`);
  } catch (err) {
    assert('Servidor en línea y respondiendo', false, `Error conectando al servidor: ${err.message}`);
    process.exit(1);
  }

  // 2. Verificación de los 6 Laboratorios
  console.log('\n2. Verificación del Catálogo de 6 Laboratorios:');
  const resLabs = await fetch(`${SERVER_URL}/api/laboratorios`);
  const dataLabs = await resLabs.json();
  assert('Catálogo de laboratorios exitoso', dataLabs.success === true && dataLabs.data.length === 6, `(${dataLabs.data.length} labs encontrados)`);

  // 3. Verificación de Horarios y Franjas de 08:00 a 22:00
  console.log('\n3. Verificación de Horarios (08:00 a 22:00 hrs):');
  const resSched = await fetch(`${SERVER_URL}/api/horarios`);
  const dataSched = await resSched.json();
  assert('Listado completo de horarios obtenido', dataSched.success === true && dataSched.data.length > 50, `(Total clases programadas: ${dataSched.data.length})`);

  const hasEarly = dataSched.data.some(h => h.hora_inicio <= '08:00:00');
  const hasLate = dataSched.data.some(h => h.hora_fin >= '22:00:00');
  assert('Cobertura matutina desde 08:00 hrs', hasEarly, '(Existe bloque 08:00)');
  assert('Cobertura nocturna hasta 22:00 hrs', hasLate, '(Existe bloque hasta 22:00)');

  // 4. Filtrado de Horarios por Laboratorio
  console.log('\n4. Filtro de Horarios por Laboratorio:');
  const resLab1 = await fetch(`${SERVER_URL}/api/horarios?laboratorio_id=1`);
  const dataLab1 = await resLab1.json();
  const allLab1 = dataLab1.data.every(h => h.laboratorio_id === 1);
  assert('Filtro por laboratorio_id=1 correcto', dataLab1.success && dataLab1.data.length > 0 && allLab1, `(${dataLab1.data.length} horarios en Lab 1)`);

  // 5. Validación de Conflicto de Horario en el mismo Laboratorio (Traslape 409)
  console.log('\n5. Detección de Conflicto por Traslape en el Mismo Laboratorio:');
  // Lab 1, Lunes (1), 08:00 a 10:00 ya está ocupado por Redes
  const resOverlap = await fetch(`${SERVER_URL}/api/horarios`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      laboratorio_id: 1,
      profesor_id: 1,
      materia_id: 1,
      dia_semana: 1,
      hora_inicio: '08:00:00',
      hora_fin: '10:00:00',
      grupo: 'TEST-X'
    })
  });
  const dataOverlap = await resOverlap.json();
  assert('Rechaza traslape en el laboratorio con código 409', resOverlap.status === 409 && dataOverlap.success === false, `(Msg: "${dataOverlap.message}")`);

  // 6. Validación de Conflicto: Docente ocupado en otro Laboratorio (409)
  console.log('\n6. Detección de Conflicto por Doble Asignación de Docente en Otro Lab:');
  // En seedData, el profesor 3 da clase en Lab 1 el Lunes de 08:00 a 10:00.
  // Intentamos asignarlo a Lab 2 el mismo Lunes de 08:00 a 10:00
  const resTeacherClash = await fetch(`${SERVER_URL}/api/horarios`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      laboratorio_id: 2,
      profesor_id: 3,
      materia_id: 2,
      dia_semana: 1,
      hora_inicio: '08:00:00',
      hora_fin: '10:00:00',
      grupo: 'TEST-Y'
    })
  });
  const dataTeacherClash = await resTeacherClash.json();
  assert('Rechaza colisión de profesor en otro lab con código 409', resTeacherClash.status === 409 && dataTeacherClash.success === false, `(Msg: "${dataTeacherClash.message}")`);

  // 7. Asignación Exitosa de Nuevo Horario en Franja Libre
  console.log('\n7. Creación de Nuevo Horario en Franja Libre:');
  // Lab 1, Sábado (6), franja de 14:00 a 16:00 está libre
  const resCreateSched = await fetch(`${SERVER_URL}/api/horarios`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      laboratorio_id: 1,
      profesor_id: 5,
      materia_id: 3,
      dia_semana: 6,
      hora_inicio: '14:00:00',
      hora_fin: '16:00:00',
      grupo: 'TEST-OK'
    })
  });
  const dataCreateSched = await resCreateSched.json();
  const createdSchedId = dataCreateSched.id;
  assert('Horario creado exitosamente en franja libre', resCreateSched.status === 200 && dataCreateSched.success === true && !!createdSchedId, `(ID asignado: ${createdSchedId})`);

  // 8. Eliminación de Horario
  console.log('\n8. Eliminación de Horario Programado:');
  const resDelSched = await fetch(`${SERVER_URL}/api/horarios/${createdSchedId}`, {
    method: 'DELETE'
  });
  const dataDelSched = await resDelSched.json();
  assert('Horario eliminado con éxito', resDelSched.status === 200 && dataDelSched.success === true, `(${dataDelSched.message})`);

  // 9. Consulta de Pase de Lista y Asistencia de Hoy con Estadísticas
  console.log('\n9. Pase de Lista y Asistencia de Hoy con Métricas:');
  const resAttToday = await fetch(`${SERVER_URL}/api/asistencias/today`);
  const dataAttToday = await resAttToday.json();
  assert('Consulta de asistencia de hoy exitosa', dataAttToday.success === true && Array.isArray(dataAttToday.data), `(Fecha: ${dataAttToday.fecha}, Clases hoy: ${dataAttToday.data.length})`);
  assert('Estadísticas en tiempo real presentes en la respuesta', dataAttToday.stats && typeof dataAttToday.stats.total === 'number' && typeof dataAttToday.stats.presentes === 'number',
    `(Total: ${dataAttToday.stats.total}, Presentes: ${dataAttToday.stats.presentes}, Retardos: ${dataAttToday.stats.retardos}, Faltas: ${dataAttToday.stats.faltas})`);

  // 10. Consulta de Asistencia para Fecha Arbitraria
  console.log('\n10. Consulta de Asistencia por Fecha Específica:');
  const testDate = '2026-09-21'; // Lunes
  const resAttDate = await fetch(`${SERVER_URL}/api/asistencias/today?fecha=${testDate}`);
  const dataAttDate = await resAttDate.json();
  assert('Consulta por fecha específica correcta', dataAttDate.success === true && dataAttDate.fecha === testDate && dataAttDate.dia_semana === 1, `(Día de la semana: Lunes [${dataAttDate.dia_semana}], clases: ${dataAttDate.data.length})`);

  // 11. Registro y Actualización de Asistencia con Sincronización WebSocket
  console.log('\n11. Registro de Asistencia en Tiempo Real (WebSockets):');
  const socketClient = io(SERVER_URL, { timeout: 5000 });
  await new Promise((resolve) => {
    socketClient.on('connect', () => {
      resolve();
    });
    setTimeout(resolve, 2000);
  });

  let receivedWsUpdate = null;
  socketClient.on('attendance:updated', (payload) => {
    receivedWsUpdate = payload;
  });

  const testHorario = dataAttToday.data.length > 0 ? dataAttToday.data[0] : { horario_id: 1, profesor_id: 3 };

  const resMarkPresent = await fetch(`${SERVER_URL}/api/asistencias/mark`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      horario_id: testHorario.horario_id,
      profesor_id: testHorario.profesor_id,
      estado: 'PRESENTE',
      observaciones: 'Prueba automatizada Fase 3',
      origen_registro: 'TEST_SUITE'
    })
  });
  const dataMarkPresent = await resMarkPresent.json();
  assert('Asistencia marcada como PRESENTE', dataMarkPresent.success === true && dataMarkPresent.data.estado === 'PRESENTE');

  // Esperar brevemente a que el evento WebSocket sea despachado
  await new Promise(r => setTimeout(r, 400));
  assert('Evento attendance:updated recibido por WebSocket en tiempo real', receivedWsUpdate !== null && receivedWsUpdate.estado === 'PRESENTE', `(Estado recibido: ${receivedWsUpdate ? receivedWsUpdate.estado : 'null'})`);

  // Actualizar asistencia a RETARDO
  const resMarkRetardo = await fetch(`${SERVER_URL}/api/asistencias/mark`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      horario_id: testHorario.horario_id,
      profesor_id: testHorario.profesor_id,
      estado: 'RETARDO',
      observaciones: 'Cambio de estado verificado',
      origen_registro: 'TEST_SUITE'
    })
  });
  const dataMarkRetardo = await resMarkRetardo.json();
  assert('Actualización de asistencia a RETARDO', dataMarkRetardo.success === true && dataMarkRetardo.data.estado === 'RETARDO');

  socketClient.disconnect();

  // 12. CRUD de Materias y Profesores en el Directorio
  console.log('\n12. Gestión de Materias y Profesores (Directorio):');

  // Materia
  const testSubjClave = `TEST-${Date.now().toString().slice(-4)}`;
  const resNewSubj = await fetch(`${SERVER_URL}/api/horarios/meta/materias`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clave: testSubjClave,
      nombre: 'Materia de Prueba Automatizada',
      creditos: 6
    })
  });
  const dataNewSubj = await resNewSubj.json();
  assert('Registro de nueva asignatura en catálogo', dataNewSubj.success === true, `(Clave: ${testSubjClave})`);

  const resAllSubj = await fetch(`${SERVER_URL}/api/horarios/meta/materias`);
  const dataAllSubj = await resAllSubj.json();
  const createdSubj = dataAllSubj.data.find(m => m.clave === testSubjClave);
  assert('Materia verificada en listado de asignaturas', !!createdSubj);

  if (createdSubj) {
    const resDelSubj = await fetch(`${SERVER_URL}/api/horarios/meta/materias/${createdSubj.id}`, { method: 'DELETE' });
    const dataDelSubj = await resDelSubj.json();
    assert('Eliminación de materia del catálogo', dataDelSubj.success === true);
  }

  // Profesor
  const testDocClave = `DOC-${Date.now().toString().slice(-3)}`;
  const resNewDoc = await fetch(`${SERVER_URL}/api/horarios/meta/profesores`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clave_empleado: testDocClave,
      nombre: 'Profesor de Prueba Automatizada',
      correo: 'test.docente@universidad.edu.mx',
      telefono: '555-9999'
    })
  });
  const dataNewDoc = await resNewDoc.json();
  assert('Registro de nuevo profesor en plantilla', dataNewDoc.success === true, `(Clave: ${testDocClave})`);

  const resAllDoc = await fetch(`${SERVER_URL}/api/horarios/meta/profesores`);
  const dataAllDoc = await resAllDoc.json();
  const createdDoc = dataAllDoc.data.find(p => p.clave_empleado === testDocClave);
  assert('Profesor verificado en plantilla docente', !!createdDoc);

  if (createdDoc) {
    const resDelDoc = await fetch(`${SERVER_URL}/api/horarios/meta/profesores/${createdDoc.id}`, { method: 'DELETE' });
    const dataDelDoc = await resDelDoc.json();
    assert('Eliminación de profesor de la plantilla', dataDelDoc.success === true);
  }

  // 13. Resumen Global de Métricas y Puntualidad
  console.log('\n13. Resumen Global de Puntualidad y Estadísticas:');
  const resSummary = await fetch(`${SERVER_URL}/api/asistencias/stats/summary`);
  const dataSummary = await resSummary.json();
  assert('Resumen global de puntualidad obtenido', dataSummary.success === true && typeof dataSummary.data.porcentaje_puntualidad === 'number',
    `(Puntualidad: ${dataSummary.data.porcentaje_puntualidad}%, Total: ${dataSummary.data.total_registros})`);

  // RESUMEN FINAL
  console.log('\n════════════════════════════════════════════════════════════════════');
  console.log(`🏁 RESULTADO FASE 3: ${passed} pruebas exitosas, ${failed} fallos.`);
  console.log('════════════════════════════════════════════════════════════════════\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runPhase3Tests().catch(err => {
  console.error('Error fatal durante la suite de pruebas Fase 3:', err);
  process.exit(1);
});
