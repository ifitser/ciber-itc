const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Listar todas las computadoras (con info de laboratorio y sesión activa si existe)
router.get('/', async (req, res) => {
  try {
    const { lab_id, estado } = req.query;
    let sql = 'SELECT * FROM computadoras';
    let params = [];

    if (lab_id) {
      sql += ' WHERE laboratorio_id = ?';
      params.push(parseInt(lab_id, 10));
    }

    const computers = await db.query(sql, params);
    const labs = await db.query('SELECT * FROM laboratorios');
    const sessions = await db.query('SELECT * FROM sesiones_uso');
    const students = await db.query('SELECT * FROM alumnos');

    const result = computers.map(pc => {
      const lab = labs.find(l => l.id === pc.laboratorio_id);
      // Buscar sesión activa en esta computadora
      const activeSession = sessions.find(s => s.computadora_id === pc.id && !s.hora_fin);
      let sessionData = null;

      if (activeSession) {
        const student = students.find(st => st.numero_control === activeSession.numero_control);
        const startTime = new Date(activeSession.hora_inicio);
        const elapsedMinutes = Math.floor((Date.now() - startTime.getTime()) / (1000 * 60));

        sessionData = {
          session_id: activeSession.id,
          numero_control: activeSession.numero_control,
          alumno_nombre: student ? student.nombre : 'Desconocido',
          carrera: student ? student.carrera : '',
          hora_inicio: activeSession.hora_inicio,
          minutos_transcurridos: elapsedMinutes
        };
      }

      return {
        ...pc,
        laboratorio_nombre: lab ? lab.nombre : 'Sin Asignar',
        sesion_activa: sessionData
      };
    });

    if (estado) {
      return res.json({ success: true, data: result.filter(c => c.estado === estado) });
    }

    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Registrar o actualizar computadora por MAC
router.post('/register', async (req, res) => {
  try {
    const { mac_address, nombre_equipo, laboratorio_id, ip_local, sistema_operativo } = req.body;

    if (!mac_address) {
      return res.status(400).json({ success: false, message: 'La dirección MAC es obligatoria.' });
    }

    const cleanMac = mac_address.trim().toUpperCase();
    const existing = await db.query('SELECT * FROM computadoras WHERE mac_address = ?', [cleanMac]);

    if (existing && existing.length > 0) {
      // Actualizar datos de red
      await db.query(
        'UPDATE computadoras SET ip_local = ?, sistema_operativo = ?, ultimo_ping = NOW() WHERE mac_address = ?',
        [ip_local || existing[0].ip_local, sistema_operativo || existing[0].sistema_operativo, cleanMac]
      );
      return res.json({ success: true, message: 'Computadora actualizada', data: existing[0] });
    }

    // Registrar nueva computadora asignándola al laboratorio indicado o al Lab 1 por defecto
    const targetLab = laboratorio_id ? parseInt(laboratorio_id, 10) : 1;
    const defaultName = nombre_equipo || `PC-${cleanMac.slice(-5).replace(':', '')}`;

    await db.query(
      'INSERT INTO computadoras (mac_address, nombre_equipo, laboratorio_id, ip_local, sistema_operativo, estado) VALUES (?, ?, ?, ?, ?, ?)',
      [cleanMac, defaultName, targetLab, ip_local || '127.0.0.1', sistema_operativo || 'Windows', 'BLOQUEADA']
    );

    const created = await db.query('SELECT * FROM computadoras WHERE mac_address = ?', [cleanMac]);
    res.json({ success: true, message: 'Computadora registrada con éxito por MAC', data: created[0] });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ─── FASE 4: Rutas de acción masiva (deben ir ANTES de /:mac para evitar conflictos) ───

// Bloqueo masivo de computadoras por laboratorio (o todos los labs)
router.post('/batch/lock', async (req, res) => {
  try {
    const { laboratorio_id } = req.body; // si se omite → todos los labs
    const io = req.app.get('io');

    let computers;
    if (laboratorio_id) {
      computers = await db.query('SELECT * FROM computadoras WHERE laboratorio_id = ?', [parseInt(laboratorio_id, 10)]);
    } else {
      computers = await db.query('SELECT * FROM computadoras');
    }

    if (!computers || computers.length === 0) {
      return res.status(404).json({ success: false, message: 'No hay computadoras para el laboratorio especificado.' });
    }

    // Cerrar sesiones activas y bloquear cada equipo
    for (const pc of computers) {
      await db.query(
        'UPDATE sesiones_uso SET hora_fin = NOW(), motivo_fin = ? WHERE computadora_id = ? AND hora_fin IS NULL',
        ['CIERRE_MASIVO', pc.id]
      );
      await db.query('UPDATE computadoras SET estado = ? WHERE id = ?', ['BLOQUEADA', pc.id]);
      if (io) {
        io.to(`pc:${pc.mac_address}`).emit('lock:set', { locked: true, reason: 'ADMIN_BATCH_LOCK' });
      }
    }

    if (io) {
      io.emit('pc:status_change', { batch: true, laboratorio_id: laboratorio_id || null });
    }

    const labMsg = laboratorio_id ? `Laboratorio ${laboratorio_id}` : 'todos los laboratorios';
    res.json({ success: true, message: `${computers.length} computadoras bloqueadas en ${labMsg}.`, count: computers.length });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Mensajería masiva a todas las PCs de un laboratorio (o todos los labs)
router.post('/batch/message', async (req, res) => {
  try {
    const { laboratorio_id, message } = req.body;
    const io = req.app.get('io');

    if (!message || !message.trim()) {
      return res.status(400).json({ success: false, message: 'El mensaje no puede estar vacío.' });
    }

    let computers;
    if (laboratorio_id) {
      computers = await db.query('SELECT * FROM computadoras WHERE laboratorio_id = ?', [parseInt(laboratorio_id, 10)]);
    } else {
      computers = await db.query('SELECT * FROM computadoras');
    }

    if (io) {
      computers.forEach(pc => {
        io.to(`pc:${pc.mac_address}`).emit('client:alert', { message: message.trim(), timestamp: new Date() });
      });
    }

    const labMsg = laboratorio_id ? `Laboratorio ${laboratorio_id}` : 'todos los laboratorios';
    res.json({ success: true, message: `Mensaje enviado a ${computers.length} equipos en ${labMsg}.`, count: computers.length });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ─── Rutas parametrizadas por MAC (deben ir DESPUÉS de las rutas estáticas) ───

// Obtener detalles de una computadora por dirección MAC
router.get('/:mac', async (req, res) => {
  try {
    const mac = req.params.mac.toUpperCase();
    const pcs = await db.query('SELECT * FROM computadoras WHERE mac_address = ?', [mac]);

    if (!pcs || pcs.length === 0) {
      return res.status(404).json({ success: false, message: `Computadora con MAC ${mac} no encontrada.` });
    }

    const pc = pcs[0];
    const labs = await db.query('SELECT * FROM laboratorios WHERE id = ?', [pc.laboratorio_id]);
    pc.laboratorio_nombre = labs.length > 0 ? labs[0].nombre : 'N/A';

    res.json({ success: true, data: pc });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Desbloquear computadora remotamente por MAC
router.post('/:mac/unlock', async (req, res) => {
  try {
    const mac = req.params.mac.toUpperCase();
    const io = req.app.get('io');

    await db.query('UPDATE computadoras SET estado = ? WHERE mac_address = ?', ['EN_USO', mac]);

    if (io) {
      // Enviar orden de desbloqueo a la sala de la computadora
      io.to(`pc:${mac}`).emit('lock:set', { locked: false, reason: 'ADMIN_OVERRIDE' });
      // Notificar a todos los paneles web
      io.emit('pc:status_change', { mac_address: mac, estado: 'EN_USO' });
    }

    res.json({ success: true, message: `Computadora ${mac} desbloqueada exitosamente.` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Bloquear computadora remotamente por MAC
router.post('/:mac/lock', async (req, res) => {
  try {
    const mac = req.params.mac.toUpperCase();
    const io = req.app.get('io');

    // Cerrar sesiones activas si existían
    const pcs = await db.query('SELECT id FROM computadoras WHERE mac_address = ?', [mac]);
    if (pcs.length > 0) {
      await db.query(
        'UPDATE sesiones_uso SET hora_fin = NOW(), motivo_fin = ? WHERE computadora_id = ? AND hora_fin IS NULL',
        ['ADMIN_FORZADO', pcs[0].id]
      );
    }

    await db.query('UPDATE computadoras SET estado = ? WHERE mac_address = ?', ['BLOQUEADA', mac]);

    if (io) {
      io.to(`pc:${mac}`).emit('lock:set', { locked: true, reason: 'ADMIN_FORCE_LOCK' });
      io.emit('pc:status_change', { mac_address: mac, estado: 'BLOQUEADA' });
    }

    res.json({ success: true, message: `Computadora ${mac} bloqueada exitosamente.` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Enviar mensaje emergente a la pantalla del cliente
router.post('/:mac/message', async (req, res) => {
  try {
    const mac = req.params.mac.toUpperCase();
    const { message } = req.body;
    const io = req.app.get('io');

    if (!message) {
      return res.status(400).json({ success: false, message: 'El mensaje no puede estar vacío.' });
    }

    if (io) {
      io.to(`pc:${mac}`).emit('client:alert', { message, timestamp: new Date() });
    }

    res.json({ success: true, message: `Mensaje enviado al equipo ${mac}.` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
