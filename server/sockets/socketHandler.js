const db = require('../config/db');

// Mapa en memoria para rastrear sockets activos por MAC
const { activeSocketsByMac, initPresence } = require('./presence');

function initSocketHandlers(io) {
  initPresence(io);
  io.on('connection', (socket) => {
    console.log(`📡 Nueva conexión socket establecida: ${socket.id} (IP: ${socket.handshake.address})`);

    // 1. Handshake del Cliente Kiosk (reporta su Dirección MAC única)
    socket.on('client:handshake', async (data) => {
      try {
        const { mac_address, hostname, ip_local, sistema_operativo, lab_id } = data || {};

        if (typeof mac_address !== 'string' || !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac_address.trim())) {
          return socket.emit('client:error', { message: 'Dirección MAC obligatoria en handshake.' });
        }

        const cleanMac = mac_address.toUpperCase().trim();
        if (socket.mac_address && socket.mac_address !== cleanMac) return socket.emit('client:error', { message: 'Esta conexión ya identifica otro equipo.' });
        const previousId = activeSocketsByMac.get(cleanMac);
        socket.mac_address = cleanMac;

        // Unir socket a la sala de esta MAC específica
        socket.join(`pc:${cleanMac}`);
        activeSocketsByMac.set(cleanMac, socket.id);
        if (previousId && previousId !== socket.id) io.sockets.sockets.get(previousId)?.disconnect(true);

        console.log(`💻 Cliente PC identificado por MAC: [${cleanMac}] (${hostname || 'PC'}) asignado a sala.`);

        // Buscar o registrar la computadora en la BD MySQL
        let pcs = await db.query('SELECT * FROM computadoras WHERE mac_address = ?', [cleanMac]);
        let pc;
        if (pcs[0]?.deleted_at) {
          activeSocketsByMac.delete(cleanMac);
          socket.leave(`pc:${cleanMac}`);
          socket.mac_address = null;
          return socket.emit('client:error', { message: 'Este equipo fue eliminado del inventario. Contacta al administrador.' });
        }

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
        if (!socket.connected || activeSocketsByMac.get(cleanMac) !== socket.id) return;
        await db.query('UPDATE computadoras SET estado = ?, ultimo_ping = NOW() WHERE mac_address = ?', [hasActiveSession ? 'EN_USO' : 'BLOQUEADA', cleanMac]);
        if (!socket.connected || activeSocketsByMac.get(cleanMac) !== socket.id) return;
        socket.data.clientReady = true;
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
      const mac = socket.mac_address;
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
      if (socket.mac_address && activeSocketsByMac.get(socket.mac_address) === socket.id) {
        const mac = socket.mac_address;
        activeSocketsByMac.delete(mac);
        console.log(`🔌 Cliente PC desconectado: [${mac}]`);

        try {
          // La disponibilidad depende de la conexión, incluso si queda una sesión abierta.
          // Una reconexión nueva no debe ser sobrescrita por una desconexión antigua.
          if (!activeSocketsByMac.has(mac)) {
            await db.query('UPDATE computadoras SET estado = ? WHERE mac_address = ?', ['DESCONECTADA', mac]);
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
