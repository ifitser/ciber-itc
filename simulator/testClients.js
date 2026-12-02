const io = require('../client/utils/phpTransport');

const SERVER_URL = process.env.SERVER_URL || 'http://localhost:3000';

// Lista de computadoras simuladas en los 6 laboratorios
const simulatedClients = [
  { mac: '00:1A:2B:01:01:01', hostname: 'LAB1-PC01', lab_id: 1, ip: '192.168.10.101', os: 'Windows 11' },
  { mac: '00:1A:2B:01:01:02', hostname: 'LAB1-PC02', lab_id: 1, ip: '192.168.10.102', os: 'Windows 11' },
  { mac: '00:1A:2B:02:02:01', hostname: 'LAB2-PC01', lab_id: 2, ip: '192.168.20.101', os: 'Ubuntu 24.04' },
  { mac: '00:1A:2B:03:03:01', hostname: 'LAB3-PC01', lab_id: 3, ip: '192.168.30.101', os: 'Windows 10' },
  { mac: '00:1A:2B:04:04:01', hostname: 'LAB4-PC01', lab_id: 4, ip: '192.168.40.101', os: 'Ubuntu 22.04' },
  { mac: '00:1A:2B:05:05:01', hostname: 'LAB5-PC01', lab_id: 5, ip: '192.168.50.101', os: 'Kali Linux' },
  { mac: '00:1A:2B:06:06:01', hostname: 'LAB6-PC01', lab_id: 6, ip: '192.168.60.101', os: 'Windows 11' }
];

console.log(`\n🤖 --- INICIANDO SIMULADOR DE COMPUTADORAS CLIENTE (6 LABORATORIOS) ---`);
console.log(`🔌 Conectando al servidor: ${SERVER_URL}\n`);

simulatedClients.forEach((client, idx) => {
  const socket = io(SERVER_URL, {
    reconnection: true,
    reconnectionDelay: 2000
  });

  socket.on('connect', () => {
    console.log(`🟢 [${client.hostname}] Conectado (MAC: ${client.mac}, Lab: ${client.lab_id})`);

    // Handshake inicial
    socket.emit('client:handshake', {
      mac_address: client.mac,
      hostname: client.hostname,
      ip_local: client.ip,
      sistema_operativo: client.os,
      lab_id: client.lab_id
    });
  });

  socket.on('client:init_state', (state) => {
    console.log(`   [${client.hostname}] Estado asignado por servidor: ${state.locked ? '🔒 BLOQUEADA' : '🟢 EN USO'}`);
  });

  socket.on('lock:set', (data) => {
    console.log(`⚡ [${client.hostname}] Orden de bloqueo recibida: ${data.locked ? '🔒 BLOQUEADA' : '🔓 DESBLOQUEADA'} (Razón: ${data.reason || 'SESION'})`);
  });

  socket.on('client:alert', (data) => {
    console.log(`📢 [${client.hostname}] MENSAJE DEL ADMIN RECIBIDO: "${data.message}"`);
  });

  // Heartbeat cada 15 segundos
  setInterval(() => {
    if (socket.connected) {
      socket.emit('client:heartbeat', { mac_address: client.mac });
    }
  }, 15000);
});

console.log('✨ Todos los clientes simulados están en línea y reportándose por dirección MAC.');
console.log('👉 Abre tu navegador en http://localhost:3000 para controlarlos en vivo.\n');
