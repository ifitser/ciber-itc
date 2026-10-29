const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Obtener las clases programadas para hoy o fecha seleccionada con estatus de asistencia y estadísticas
router.get('/today', async (req, res) => {
  try {
    const { fecha, dia_semana, laboratorio_id } = req.query;

    let targetDate = new Date();
    if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      // Ajustar fecha UTC a local evitando desfaces
      const parts = fecha.split('-');
      targetDate = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    }

    // Día de la semana (1=Lunes, 2=Martes ... 6=Sábado, 7=Domingo)
    let dayOfWeek = dia_semana ? parseInt(dia_semana, 10) : targetDate.getDay();
    if (dayOfWeek === 0) dayOfWeek = 7; // Domingo

    const dateStr = targetDate.toISOString().split('T')[0];

    // Consultar horarios para este día de la semana
    let sqlHorarios = 'SELECT * FROM horarios WHERE dia_semana = ?';
    let paramsHorarios = [dayOfWeek];

    if (laboratorio_id && laboratorio_id !== 'all') {
      sqlHorarios += ' AND laboratorio_id = ?';
      paramsHorarios.push(parseInt(laboratorio_id, 10));
    }

    const horarios = await db.query(sqlHorarios, paramsHorarios);
    const labs = await db.query('SELECT * FROM laboratorios');
    const profesores = await db.query('SELECT * FROM profesores');
    const materias = await db.query('SELECT * FROM materias');
    const asistencias = await db.query('SELECT * FROM asistencias WHERE fecha = ?', [dateStr]);

    // Hora actual para determinar si está en curso
    const now = new Date();
    const isToday = dateStr === now.toISOString().split('T')[0];
    const currentHours = String(now.getHours()).padStart(2, '0');
    const currentMinutes = String(now.getMinutes()).padStart(2, '0');
    const currentTimeStr = `${currentHours}:${currentMinutes}:00`;

    const result = horarios.map(h => {
      const lab = labs.find(l => l.id === h.laboratorio_id);
      const prof = profesores.find(p => p.id === h.profesor_id);
      const mat = materias.find(m => m.id === h.materia_id);
      const asist = asistencias.find(a => a.horario_id === h.id);

      const enCurso = isToday && (currentTimeStr >= h.hora_inicio && currentTimeStr <= h.hora_fin);

      return {
        horario_id: h.id,
        laboratorio_id: h.laboratorio_id,
        laboratorio_nombre: lab ? lab.nombre : `Lab ${h.laboratorio_id}`,
        profesor_id: h.profesor_id,
        profesor_nombre: prof ? prof.nombre : 'N/A',
        profesor_clave: prof ? prof.clave_empleado : '',
        profesor_correo: prof ? prof.correo : '',
        materia_id: h.materia_id,
        materia_nombre: mat ? mat.nombre : 'N/A',
        materia_clave: mat ? mat.clave : '',
        hora_inicio: h.hora_inicio,
        hora_fin: h.hora_fin,
        grupo: h.grupo,
        en_curso: enCurso,
        asistencia: asist ? {
          id: asist.id,
          estado: asist.estado,
          hora_registro: asist.hora_registro,
          observaciones: asist.observaciones,
          origen_registro: asist.origen_registro
        } : {
          id: null,
          estado: 'PENDIENTE',
          hora_registro: null,
          observaciones: '',
          origen_registro: null
        }
      };
    });

    // Ordenar por hora de inicio y laboratorio
    result.sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio) || a.laboratorio_id - b.laboratorio_id);

    // Calcular estadísticas en tiempo real
    const stats = {
      total: result.length,
      presentes: result.filter(r => r.asistencia.estado === 'PRESENTE').length,
      retardos: result.filter(r => r.asistencia.estado === 'RETARDO').length,
      faltas: result.filter(r => r.asistencia.estado === 'FALTA').length,
      justificados: result.filter(r => r.asistencia.estado === 'JUSTIFICADO').length,
      pendientes: result.filter(r => r.asistencia.estado === 'PENDIENTE').length,
      en_curso: result.filter(r => r.en_curso).length
    };

    res.json({
      success: true,
      fecha: dateStr,
      dia_semana: dayOfWeek,
      stats,
      data: result
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Marcar o actualizar la asistencia de un profesor (desde Admin Local o Web)
router.post('/mark', async (req, res) => {
  try {
    const { horario_id, profesor_id, estado, observaciones, origen_registro, fecha } = req.body;
    const io = req.app.get('io');

    if (!horario_id || !profesor_id || !estado) {
      return res.status(400).json({
        success: false,
        message: 'horario_id, profesor_id y estado (PRESENTE, RETARDO, FALTA, JUSTIFICADO) son requeridos.'
      });
    }

    const todayStr = fecha || new Date().toISOString().split('T')[0];
    const nowTimeStr = new Date().toTimeString().split(' ')[0];

    // Verificar si ya existe registro para este horario en la fecha seleccionada
    const existing = await db.query(
      'SELECT id FROM asistencias WHERE horario_id = ? AND fecha = ?',
      [parseInt(horario_id, 10), todayStr]
    );

    let asistenciaId;
    if (existing && existing.length > 0) {
      asistenciaId = existing[0].id;
      await db.query(
        'UPDATE asistencias SET estado = ?, observaciones = ?, origen_registro = ?, hora_registro = ? WHERE id = ?',
        [estado, observaciones || '', origen_registro || 'ADMIN_LOCAL', nowTimeStr, asistenciaId]
      );
    } else {
      const insertResult = await db.query(
        'INSERT INTO asistencias (horario_id, profesor_id, fecha, hora_registro, estado, observaciones, origen_registro) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [
          parseInt(horario_id, 10),
          parseInt(profesor_id, 10),
          todayStr,
          nowTimeStr,
          estado,
          observaciones || '',
          origen_registro || 'ADMIN_LOCAL'
        ]
      );
      asistenciaId = insertResult.insertId;
    }

    // Sincronizar en tiempo real con todos los clientes Web y Admin conectados
    const payload = {
      id: asistenciaId,
      horario_id: parseInt(horario_id, 10),
      profesor_id: parseInt(profesor_id, 10),
      fecha: todayStr,
      hora_registro: nowTimeStr,
      estado,
      observaciones: observaciones || '',
      origen_registro: origen_registro || 'ADMIN_LOCAL'
    };

    if (io) {
      io.emit('attendance:updated', payload);
    }

    res.json({
      success: true,
      message: `Asistencia registrada como "${estado}" correctamente.`,
      data: payload
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Historial de asistencias con filtros
router.get('/history', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, profesor_id, laboratorio_id, estado } = req.query;
    let asistencias = await db.query('SELECT * FROM asistencias ORDER BY fecha DESC, hora_registro DESC');
    const horarios = await db.query('SELECT * FROM horarios');
    const profesores = await db.query('SELECT * FROM profesores');
    const materias = await db.query('SELECT * FROM materias');
    const labs = await db.query('SELECT * FROM laboratorios');

    let enriched = asistencias.map(a => {
      const h = horarios.find(hor => hor.id === a.horario_id);
      const prof = profesores.find(p => p.id === a.profesor_id);
      const mat = h ? materias.find(m => m.id === h.materia_id) : null;
      const lab = h ? labs.find(l => l.id === h.laboratorio_id) : null;

      return {
        ...a,
        profesor_nombre: prof ? prof.nombre : 'N/A',
        profesor_clave: prof ? prof.clave_empleado : '',
        materia_nombre: mat ? mat.nombre : 'N/A',
        laboratorio_id: lab ? lab.id : null,
        laboratorio_nombre: lab ? lab.nombre : 'N/A',
        hora_inicio: h ? h.hora_inicio : '',
        hora_fin: h ? h.hora_fin : ''
      };
    });

    if (profesor_id) {
      enriched = enriched.filter(a => a.profesor_id === parseInt(profesor_id, 10));
    }
    if (laboratorio_id) {
      enriched = enriched.filter(a => a.laboratorio_id === parseInt(laboratorio_id, 10));
    }
    if (estado) {
      enriched = enriched.filter(a => a.estado === estado);
    }
    if (fecha_inicio) {
      enriched = enriched.filter(a => a.fecha >= fecha_inicio);
    }
    if (fecha_fin) {
      enriched = enriched.filter(a => a.fecha <= fecha_fin);
    }

    res.json({ success: true, data: enriched });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Resumen global de puntualidad y métricas para auditoría
router.get('/stats/summary', async (req, res) => {
  try {
    const asistencias = await db.query('SELECT * FROM asistencias');
    const total = asistencias.length;
    const presentes = asistencias.filter(a => a.estado === 'PRESENTE').length;
    const retardos = asistencias.filter(a => a.estado === 'RETARDO').length;
    const faltas = asistencias.filter(a => a.estado === 'FALTA').length;
    const justificados = asistencias.filter(a => a.estado === 'JUSTIFICADO').length;
    const puntualidadPorcentaje = total > 0 ? Math.round((presentes / total) * 100) : 100;

    res.json({
      success: true,
      data: {
        total_registros: total,
        presentes,
        retardos,
        faltas,
        justificados,
        porcentaje_puntualidad: puntualidadPorcentaje
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
