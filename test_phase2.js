const { getPhysicalMacAddress, normalizeMac, isVirtualInterface } = require('./client/utils/macHelper');
const io = require('socket.io-client');

const SERVER_URL = 'http://localhost:3000';

async function runTests() {
  console.log('╔════════════════════════════════════════════════════════╗');
  console.log('║   🧪 SUITE DE PRUEBAS AUTOMATIZADAS - FASE 2 CIBER 2.0  ║');
  console.log('╚════════════════════════════════════════════════════════╝\n');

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

  // PRUEBA 1: Detección de MAC Física
  console.log('1. Verificación del Módulo de Detección de MAC Física:');
  const detected = getPhysicalMacAddress();
  console.log('     Datos obtenidos:', detected);

  assert('Detección de MAC válida', /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(detected.mac), `(${detected.mac})`);
  assert('Descarte de vEthernet / Hyper-V', detected.mac !== '00:15:5D:FB:82:F6', `(MAC no coincide con switch virtual Hyper-V)`);
  assert('Interfaz física identificada', detected.interfaceName && !isVirtualInterface(detected.interfaceName), `(${detected.interfaceName})`);
  assert('IP local IPv4 válida', detected.ip && detected.ip !== '127.0.0.1', `(${detected.ip})`);

  // PRUEBA 2: Soporte de Override Manual de MAC
  console.log('\n2. Verificación de Override Manual de MAC:');
  const overrideMac = '00:11:22:33:44:55';
  const custom = getPhysicalMacAddress(overrideMac);
  assert('Acepta override manual', custom.mac === overrideMac, `(${custom.mac})`);

  // PRUEBA 3: Normalización de formatos de MAC
  console.log('\n3. Normalización de formatos de MAC:');
  assert('Normaliza formato con guiones', normalizeMac('a8-3b-76-0d-6e-df') === 'A8:3B:76:0D:6E:DF');
  assert('Rechaza MACs inválidas', normalizeMac('invalido-123') === null);

  // PRUEBA 4: Handshake WebSocket con Servidor Central
  console.log('\n4. Comunicación WebSocket (Cliente -> Servidor Central):');
  const socket = io(SERVER_URL, { timeout: 5000 });

  await new Promise((resolve) => {
    socket.on('connect', () => {
      assert('Conexión WebSocket establecida con Servidor', true, `(socket_id: ${socket.id})`);

      // Enviar Handshake con la MAC real
      socket.emit('client:handshake', {
        mac_address: detected.mac,
        hostname: 'LAB-TEST-PC',
        ip_local: detected.ip,
        sistema_operativo: 'Windows 11',
        lab_id: 1
      });
    });

    socket.on('client:init_state', (data) => {
      assert('Servidor responde client:init_state', data && typeof data.locked === 'boolean', `(locked: ${data.locked})`);
      resolve();
    });

    setTimeout(() => {
      resolve();
    }, 4000);
  });

  // PRUEBA 5: Desbloqueo por Número de Control
  console.log('\n5. Prueba de Inicio de Sesión / Desbloqueo por No. Control:');
  try {
    // Alumno válido: 21210001
    const resValid = await fetch(`${SERVER_URL}/api/sessions/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mac_address: detected.mac,
        numero_control: '21210001'
      })
    });
    const dataValid = await resValid.json();
    assert('Inicio de sesión con No. Control válido', dataValid.success === true, `(Alumno: ${dataValid.student ? dataValid.student.nombre : 'N/A'})`);

    // Alumno inexistente: 99999999
    const resInvalid = await fetch(`${SERVER_URL}/api/sessions/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mac_address: detected.mac,
        numero_control: '99999999'
      })
    });
    const dataInvalid = await resInvalid.json();
    assert('Rechazo de No. Control no registrado', dataInvalid.success === false, `(Mensaje: ${dataInvalid.message})`);

    // PRUEBA 6: Cierre de Sesión y Bloqueo
    console.log('\n6. Prueba de Finalización de Sesión / Bloqueo:');
    const resEnd = await fetch(`${SERVER_URL}/api/sessions/end`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mac_address: detected.mac,
        motivo: 'USUARIO'
      })
    });
    const dataEnd = await resEnd.json();
    assert('Cierre de sesión exitoso y re-bloqueo', dataEnd.success === true, `(${dataEnd.message})`);

  } catch (err) {
    assert('Error en peticiones HTTP al servidor', false, err.message);
  }

  socket.disconnect();

  console.log('\n════════════════════════════════════════════════════════');
  console.log(`🏁 RESULTADO: ${passed} pruebas exitosas, ${failed} fallos.`);
  if (failed) process.exitCode = 1;
  console.log('════════════════════════════════════════════════════════\n');
}

runTests().catch(err => {
  console.error('Error general de la prueba:', err);
  process.exit(1);
});
