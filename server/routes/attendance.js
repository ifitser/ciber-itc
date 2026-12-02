const express = require('express');
const router = express.Router();
const db = require('../config/db');
const schoolDate = require('../utils/schoolDate');
function invalid(message, status = 400) { const error = new Error(message); error.status = status; throw error; }
async function classForDate(id, date) {
  const day = schoolDate.dateDay(date);
  if (!Number.isSafeInteger(Number(id)) || Number(id) < 1) invalid('Horario inválido.');
  const rows = await db.query('SELECT * FROM horarios WHERE id = ?' + (db.getDriver() === 'mysql' ? ' FOR UPDATE' : ''), [Number(id)]);
  if (!rows.length) invalid('El horario ya no existe.', 404);
  if (rows[0].dia_semana !== day) invalid('La fecha debe corresponder al día de esta clase.');
  return rows[0];
}

// Obtener las clases programadas para hoy o fecha seleccionada con estatus de asistencia y estadísticas
router.get('/today', async (req, res) => {
  try {
    const { fecha, dia_semana, laboratorio_id } = req.query;

    const dateStr = fecha || schoolDate.today();
    const calendarDay = schoolDate.dateDay(dateStr);
    const dayOfWeek = dia_semana ? Number(dia_semana) : calendarDay;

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
    const isToday = dateStr === schoolDate.today();
    const currentTimeStr = schoolDate.time();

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
router.get('/record', async (req, res) => {
  try {
    schoolDate.dateDay(req.query.fecha);
    const data = await db.transaction(async () => {
      await classForDate(req.query.horario_id, req.query.fecha);
      const rows = await db.query('SELECT * FROM asistencias WHERE horario_id = ? AND fecha = ?', [Number(req.query.horario_id), req.query.fecha]);
      return rows[0] || null;
    });
    res.json({ success: true, data });
  } catch (error) { res.status(error.status || 400).json({ success: false, message: error.message }); }
});

router.post('/mark', async (req, res) => {
  try {
    const { horario_id, profesor_id, estado } = req.body;
    const fecha = req.body.fecha || schoolDate.today();
    schoolDate.dateDay(fecha);
    const observaciones = req.body.observaciones ?? '';
    const origen = req.body.origen_registro || 'WEB';
    if (!['PRESENTE', 'RETARDO', 'FALTA', 'JUSTIFICADO'].includes(estado)) invalid('Selecciona un estado de asistencia válido.');
    if (!['WEB', 'ADMIN_LOCAL'].includes(origen)) invalid('Origen de asistencia inválido.');
    if (typeof observaciones !== 'string' || observaciones.length > 2000) invalid('Las observaciones deben tener como máximo 2000 caracteres.');
    const payload = await db.transaction(async () => {
      const horario = await classForDate(horario_id, fecha);
      if (horario.profesor_id !== Number(profesor_id)) invalid('El docente no corresponde a esta clase. Actualiza el horario.');
      const existing = await db.query('SELECT * FROM asistencias WHERE horario_id = ? AND fecha = ?', [horario.id, fecha]);
      const hora = schoolDate.time();
      let id;
      if (existing.length) {
        if (existing[0].profesor_id !== horario.profesor_id) invalid('La asistencia existente corresponde a otro docente. Revisa el historial antes de modificarla.', 409);
        id = existing[0].id;
        await db.query('UPDATE asistencias SET estado = ?, observaciones = ?, origen_registro = ?, hora_registro = ? WHERE id = ?', [estado, observaciones, origen, hora, id]);
      } else {
        const result = await db.query('INSERT INTO asistencias (horario_id, profesor_id, fecha, hora_registro, estado, observaciones, origen_registro) VALUES (?, ?, ?, ?, ?, ?, ?)', [horario.id, horario.profesor_id, fecha, hora, estado, observaciones, origen]);
        id = result.insertId;
      }
      return { id, horario_id: horario.id, profesor_id: horario.profesor_id, fecha, hora_registro: hora, estado, observaciones, origen_registro: origen };
    });
    req.app.get('io')?.emit('attendance:updated', payload);
    res.json({ success: true, message: 'Asistencia guardada.', data: payload });
  } catch (error) { res.status(error.status || 400).json({ success: false, message: error.message }); }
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
