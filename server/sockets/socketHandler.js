const db = require('../config/db');

// Mapa en memoria para rastrear sockets activos por MAC
const activeSocketsByMac = new Map();

function initSocketHandlers(io) {
  io.on('connection', (socket) => {
    console.log(`📡 Nueva conexión socket establecida: ${socket.id} (IP: ${socket.handshake.address})`);

    // 1. Handshake del Cliente Kiosk (reporta su Dirección MAC única)
    socket.on('client:handshake', async (data) => {
      try {
        const { mac_address, hostname, ip_local, sistema_operativo, lab_id } = data || {};

        if (!mac_address) {
          return socket.emit('client:error', { message: 'Dirección MAC obligatoria en handshake.' });
        }

        const cleanMac = mac_address.toUpperCase().trim();
        socket.mac_address = cleanMac;

        // Unir socket a la sala de esta MAC específica
        socket.join(`pc:${cleanMac}`);
        activeSocketsByMac.set(cleanMac, socket.id);

        console.log(`💻 Cliente PC identificado por MAC: [${cleanMac}] (${hostname || 'PC'}) asignado a sala.`);

        // Buscar o registrar la computadora en la BD MySQL
        let pcs = await db.query('SELECT * FROM computadoras WHERE mac_address = ?', [cleanMac]);
        let pc;

        if (pcs.length === 0) {
          // Registro dinámico de PC no reconocida
          const targetLab = lab_id ? parseInt(lab_id, 10) : 1;
          const pcName = hostname || `PC-${cleanMac.slice(-5).replace(':', '')}`;
          await db.query(
            'INSERT INTO computadoras (mac_address, nombre_equipo, laboratorio_id, ip_local, sistema_operativo, estado) VALUES (?, ?, ?, ?, ?, ?)',
            [cleanMac, pcName, targetLab, ip_local || '127.0.0.1', sistema_operativo || 'Windows', 'BLOQUEADA']
          );
          const newPcs = await db.query('SELECT * FROM computadoras WHERE mac_address = ?', [cleanMac]);
          pc = newPcs[0];
        } else {
          pc = pcs[0];
          // Actualizar IP y último ping
          await db.query(
            'UPDATE computadoras SET ip_local = ?, sistema_operativo = ?, ultimo_ping = NOW() WHERE mac_address = ?',
            [ip_local || pc.ip_local, sistema_operativo || pc.sistema_operativo, cleanMac]
          );
        }

        // Verificar si la computadora tiene una sesión activa abierta
        const sessions = await db.query('SELECT * FROM sesiones_uso WHERE computadora_id = ? AND hora_fin IS NULL', [pc.id]);
        const hasActiveSession = sessions.length > 0;
        let studentInfo = null;

        if (hasActiveSession) {
          const students = await db.query('SELECT * FROM alumnos WHERE numero_control = ?', [sessions[0].numero_control]);
          if (students.length > 0) {
            studentInfo = {
              numero_control: students[0].numero_control,
              nombre: students[0].nombre,
              carrera: students[0].carrera
            };
          }
        }

        // Responder al cliente su estado inicial: ¿debe bloquearse o desbloquearse?
        socket.emit('client:init_state', {
          success: true,
          mac_address: cleanMac,
          locked: !hasActiveSession,
          pc_name: pc.nombre_equipo,
          laboratorio_id: pc.laboratorio_id,
          active_session: hasActiveSession ? {
            session_id: sessions[0].id,
            student: studentInfo,
            start_time: sessions[0].hora_inicio
          } : null
        });

        // Notificar a administradores y portal web de la conexión del equipo
        io.emit('pc:connected', {
          mac_address: cleanMac,
          nombre_equipo: pc.nombre_equipo,
          laboratorio_id: pc.laboratorio_id,
          estado: hasActiveSession ? 'EN_USO' : 'BLOQUEADA',
          ip_local: pc.ip_local
        });
      } catch (err) {
        console.error('Error en client:handshake:', err);
        socket.emit('client:error', { message: 'Error interno en handshake.' });
      }
    });

    // 2. Heartbeat periódico del cliente para mantener el socket vivo y registrar actividad
    socket.on('client:heartbeat', async (data) => {
      const mac = (data && data.mac_address) || socket.mac_address;
      if (mac) {
        try {
          await db.query('UPDATE computadoras SET ultimo_ping = NOW() WHERE mac_address = ?', [mac.toUpperCase()]);
        } catch (e) {
          // Silencioso
        }
      }
    });

    // 3. Suscripción de Administradores / Portal Web
    socket.on('admin:subscribe', () => {
      socket.join('admins');
      console.log(`👨‍💼 Admin/Web suscrito a transmisiones en tiempo real: ${socket.id}`);
    });

    // 4. Desconexión
    socket.on('disconnect', async () => {
      if (socket.mac_address) {
        const mac = socket.mac_address;
        activeSocketsByMac.delete(mac);
        console.log(`🔌 Cliente PC desconectado: [${mac}]`);

        try {
          // Marcar como desconectada si no está en uso
          const pcs = await db.query('SELECT * FROM computadoras WHERE mac_address = ?', [mac]);
          if (pcs.length > 0 && pcs[0].estado !== 'EN_USO') {
            await db.query('UPDATE computadoras SET estado = "DESCONECTADA" WHERE mac_address = ?', [mac]);
          }

          io.emit('pc:disconnected', { mac_address: mac });
        } catch (err) {
          console.error('Error en disconnect handler:', err);
        }
      }
    });
  });
}

module.exports = {
  initSocketHandlers,
  activeSocketsByMac
};
