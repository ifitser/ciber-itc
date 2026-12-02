const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Iniciar sesión de uso en una computadora por MAC y Número de Control
router.post('/start', async (req, res) => {
  try {
    const { mac_address, numero_control } = req.body;
    const io = req.app.get('io');

    if (!mac_address || !numero_control) {
      return res.status(400).json({ success: false, message: 'MAC y Número de control son obligatorios.' });
    }

    const cleanMac = mac_address.toUpperCase().trim();
    const cleanNoControl = String(numero_control).trim();

    // 1. Validar Alumno
    const students = await db.query('SELECT * FROM alumnos WHERE numero_control = ?', [cleanNoControl]);
    if (!students || students.length === 0) {
      return res.status(404).json({ success: false, message: 'Número de control no registrado.' });
    }
    const student = students[0];

    // 2. Obtener Computadora por MAC
    let pcs = await db.query('SELECT * FROM computadoras WHERE mac_address = ?', [cleanMac]);
    if (pcs[0]?.deleted_at) return res.status(409).json({ success: false, message: 'Este equipo fue eliminado del inventario.' });
    if (!pcs || pcs.length === 0) {
      // Auto-registrar si es nueva
      await db.query(
        'INSERT INTO computadoras (mac_address, nombre_equipo, laboratorio_id, estado) VALUES (?, ?, ?, ?)',
        [cleanMac, `PC-${cleanMac.slice(-5).replace(':', '')}`, 1, 'EN_USO']
      );
      pcs = await db.query('SELECT * FROM computadoras WHERE mac_address = ?', [cleanMac]);
    }
    const pc = pcs[0];

    // 3. Cerrar cualquier sesión pendiente previa en esta PC
    await db.query('UPDATE sesiones_uso SET hora_fin = NOW(), motivo_fin = ? WHERE computadora_id = ? AND hora_fin IS NULL', ['DESCONEXION', pc.id]);

    // 4. Crear nueva sesión de uso
    const result = await db.query(
      'INSERT INTO sesiones_uso (computadora_id, numero_control) VALUES (?, ?)',
      [pc.id, cleanNoControl]
    );
    const sessionId = result.insertId;

    // 5. Actualizar estado de la computadora a EN_USO
    await db.query('UPDATE computadoras SET estado = ? WHERE mac_address = ?', ['EN_USO', cleanMac]);

    // 6. Notificar por Sockets
    if (io) {
      // Ordenar al cliente desbloquearse
      io.to(`pc:${cleanMac}`).emit('lock:set', {
        locked: false,
        session_id: sessionId,
        student: {
          numero_control: student.numero_control,
          nombre: student.nombre,
          carrera: student.carrera
        },
        start_time: new Date()
      });

      // Notificar al panel de control y auditoría
      io.emit('pc:status_change', {
        mac_address: cleanMac,
        estado: 'EN_USO',
        sesion_activa: {
          session_id: sessionId,
          numero_control: student.numero_control,
          alumno_nombre: student.nombre,
          carrera: student.carrera,
          hora_inicio: new Date(),
          minutos_transcurridos: 0
        }
      });
    }

    res.json({
      success: true,
      message: 'Sesión iniciada con éxito. Equipo desbloqueado.',
      session_id: sessionId,
      student: {
        numero_control: student.numero_control,
        nombre: student.nombre,
        carrera: student.carrera
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Finalizar sesión de uso (desde el alumno, admin o desconexión)
router.post('/end', async (req, res) => {
  try {
    const { mac_address, session_id, motivo } = req.body;
    const io = req.app.get('io');

    if (!mac_address && !session_id) {
      return res.status(400).json({ success: false, message: 'Se requiere mac_address o session_id.' });
    }

    let targetMac = mac_address ? mac_address.toUpperCase().trim() : null;
    let targetSessionId = session_id;

    if (!targetMac && targetSessionId) {
      const sessions = await db.query('SELECT s.*, c.mac_address FROM sesiones_uso s JOIN computadoras c ON s.computadora_id = c.id WHERE s.id = ?', [targetSessionId]);
      if (sessions.length > 0) {
        targetMac = sessions[0].mac_address;
      }
    }

    if (!targetSessionId && targetMac) {
      const pcs = await db.query('SELECT id FROM computadoras WHERE mac_address = ?', [targetMac]);
      if (pcs.length > 0) {
        const activeSessions = await db.query('SELECT id FROM sesiones_uso WHERE computadora_id = ? AND hora_fin IS NULL', [pcs[0].id]);
        if (activeSessions.length > 0) {
          targetSessionId = activeSessions[0].id;
        }
      }
    }

    // Actualizar sesión
    if (targetSessionId) {
      await db.query(
        'UPDATE sesiones_uso SET hora_fin = NOW(), motivo_fin = ? WHERE id = ?',
        [motivo || 'USUARIO', targetSessionId]
      );
    }

    // Marcar computadora como BLOQUEADA
    if (targetMac) {
      await db.query('UPDATE computadoras SET estado = ? WHERE mac_address = ?', ['BLOQUEADA', targetMac]);

      // Emitir bloqueo al cliente físico
      if (io) {
        io.to(`pc:${targetMac}`).emit('lock:set', {
          locked: true,
          reason: motivo || 'SESSION_CLOSED'
        });

        io.emit('pc:status_change', {
          mac_address: targetMac,
          estado: 'BLOQUEADA',
          sesion_activa: null
        });
      }
    }

    res.json({
      success: true,
      message: 'Sesión finalizada y computadora bloqueada correctamente.'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Listar sesiones activas en este instante
router.get('/active', async (req, res) => {
  try {
    const sessions = await db.query('SELECT * FROM sesiones_uso WHERE hora_fin IS NULL');
    const computers = await db.query('SELECT * FROM computadoras');
    const students = await db.query('SELECT * FROM alumnos');
    const labs = await db.query('SELECT * FROM laboratorios');

    const enriched = sessions.map(s => {
      const pc = computers.find(c => c.id === s.computadora_id);
      const st = students.find(a => a.numero_control === s.numero_control);
      const lab = pc ? labs.find(l => l.id === pc.laboratorio_id) : null;
      const startTime = new Date(s.hora_inicio);

      return {
        ...s,
        nombre_equipo: pc ? pc.nombre_equipo : 'N/A',
        mac_address: pc ? pc.mac_address : 'N/A',
        laboratorio_nombre: lab ? lab.nombre : 'N/A',
        alumno_nombre: st ? st.nombre : 'Desconocido',
        carrera: st ? st.carrera : '',
        minutos_transcurridos: Math.floor((Date.now() - startTime.getTime()) / (1000 * 60))
      };
    });

    res.json({ success: true, data: enriched });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
