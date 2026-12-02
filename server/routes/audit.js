const { withPresence, isOnline } = require('../sockets/presence');
const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Consulta de historial de sesiones con filtros completos (Fase 4: rango de fechas + estado)
router.get('/sessions', async (req, res) => {
  try {
    const { numero_control, laboratorio_id, fecha, mac_address, fecha_inicio, fecha_fin, estado } = req.query;

    const sessions = await db.query('SELECT * FROM sesiones_uso ORDER BY hora_inicio DESC');
    const computers = (await db.query('SELECT * FROM computadoras')).map(withPresence);
    const students = await db.query('SELECT * FROM alumnos');
    const labs = await db.query('SELECT * FROM laboratorios');

    let result = sessions.map(s => {
      const pc = computers.find(c => c.id === s.computadora_id);
      const student = students.find(st => st.numero_control === s.numero_control);
      const lab = pc ? labs.find(l => l.id === pc.laboratorio_id) : null;

      const inicio = new Date(s.hora_inicio);
      const fin = s.hora_fin ? new Date(s.hora_fin) : null;
      const duracionMin = s.duracion_minutos || (fin ? Math.round((fin - inicio) / 60000) : Math.round((Date.now() - inicio) / 60000));

      return {
        id: s.id,
        numero_control: s.numero_control,
        alumno_nombre: student ? student.nombre : 'Desconocido',
        carrera: student ? student.carrera : 'N/A',
        computadora_id: s.computadora_id,
        nombre_equipo: pc ? pc.nombre_equipo : 'N/A',
        mac_address: pc ? pc.mac_address : 'N/A',
        laboratorio_id: pc ? pc.laboratorio_id : null,
        laboratorio_nombre: lab ? lab.nombre : 'N/A',
        hora_inicio: s.hora_inicio,
        hora_fin: s.hora_fin,
        duracion_minutos: duracionMin,
        motivo_fin: s.motivo_fin,
        en_curso: !s.hora_fin
      };
    });

    if (numero_control) {
      result = result.filter(r => r.numero_control.toLowerCase().includes(numero_control.toLowerCase()));
    }
    if (laboratorio_id) {
      result = result.filter(r => r.laboratorio_id === parseInt(laboratorio_id, 10));
    }
    if (mac_address) {
      result = result.filter(r => r.mac_address.toLowerCase().includes(mac_address.toLowerCase()));
    }
    // Soporte para fecha puntual (legacy) O rango de fechas (Fase 4)
    if (fecha) {
      result = result.filter(r => {
        const d = new Date(r.hora_inicio).toISOString().split('T')[0];
        return d === fecha;
      });
    } else {
      if (fecha_inicio) {
        result = result.filter(r => new Date(r.hora_inicio).toISOString().split('T')[0] >= fecha_inicio);
      }
      if (fecha_fin) {
        result = result.filter(r => new Date(r.hora_inicio).toISOString().split('T')[0] <= fecha_fin);
      }
    }
    // Filtro por estado: 'en_curso' | 'finalizadas'
    if (estado === 'en_curso') {
      result = result.filter(r => r.en_curso);
    } else if (estado === 'finalizadas') {
      result = result.filter(r => !r.en_curso);
    }

    res.json({ success: true, total: result.length, data: result });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Estadísticas globales analíticas para el Dashboard (Fase 4: KPIs avanzados)
router.get('/stats', async (req, res) => {
  try {
    const computers = (await db.query('SELECT * FROM computadoras WHERE deleted_at IS NULL')).map(withPresence);
    const sessions = await db.query('SELECT * FROM sesiones_uso');
    const students = await db.query('SELECT * FROM alumnos');
    const labs = await db.query('SELECT * FROM laboratorios');

    const totalComputadoras = computers.length;
    const enUso = computers.filter(c => c.estado === 'EN_USO').length;
    const bloqueadas = computers.filter(c => c.estado === 'BLOQUEADA').length;
    const desconectadas = computers.filter(c => c.estado === 'DESCONECTADA').length;

    // Sesiones de hoy
    const todayStr = new Date().toISOString().split('T')[0];
    const sesionesHoy = sessions.filter(s => {
      const d = new Date(s.hora_inicio).toISOString().split('T')[0];
      return d === todayStr;
    });
    const minutosTotalesHoy = sesionesHoy.reduce((acc, s) => acc + (s.duracion_minutos || 0), 0);

    // KPIs analíticos históricos
    const totalSesiones = sessions.length;
    const minutosHistoricos = sessions.reduce((acc, s) => acc + (s.duracion_minutos || 0), 0);
    const horasHistoricas = Math.round(minutosHistoricos / 60 * 10) / 10;
    const promedioSesionMin = totalSesiones > 0 ? Math.round(minutosHistoricos / totalSesiones) : 0;

    // Alumnos únicos atendidos (con al menos una sesión registrada)
    const alumnosUnicos = new Set(sessions.map(s => s.numero_control)).size;

    // Tasa de uso: % de computadoras que han tenido al menos 1 sesión
    const pcsConSesion = new Set(sessions.map(s => s.computadora_id)).size;
    const tasaUso = totalComputadoras > 0 ? Math.round((pcsConSesion / totalComputadoras) * 100) : 0;

    res.json({
      success: true,
      stats: {
        // Métricas de estado actual
        total_laboratorios: labs.length,
        total_computadoras: totalComputadoras,
        computadoras_en_uso: enUso,
        computadoras_bloqueadas: bloqueadas,
        computadoras_desconectadas: desconectadas,
        sesiones_hoy: sesionesHoy.length,
        minutos_totales_hoy: minutosTotalesHoy,
        alumnos_registrados: students.length,
        // KPIs analíticos históricos (Fase 4)
        total_sesiones_historicas: totalSesiones,
        horas_totales_historicas: horasHistoricas,
        promedio_sesion_minutos: promedioSesionMin,
        alumnos_unicos_atendidos: alumnosUnicos,
        tasa_uso_computadoras: tasaUso
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Exportar historial de sesiones a formato CSV
router.get('/export/csv', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, laboratorio_id } = req.query;
    const sessions = await db.query('SELECT * FROM sesiones_uso ORDER BY hora_inicio DESC');
    const computers = (await db.query('SELECT * FROM computadoras')).map(withPresence);
    const students = await db.query('SELECT * FROM alumnos');
    const labs = await db.query('SELECT * FROM laboratorios');

    let filteredSessions = sessions;
    if (fecha_inicio) filteredSessions = filteredSessions.filter(s => new Date(s.hora_inicio).toISOString().split('T')[0] >= fecha_inicio);
    if (fecha_fin) filteredSessions = filteredSessions.filter(s => new Date(s.hora_inicio).toISOString().split('T')[0] <= fecha_fin);
    if (laboratorio_id) {
      const labPcs = computers.filter(c => c.laboratorio_id === parseInt(laboratorio_id, 10)).map(c => c.id);
      filteredSessions = filteredSessions.filter(s => labPcs.includes(s.computadora_id));
    }

    let csv = '\uFEFF'; // BOM para Excel
    csv += 'ID,Numero_Control,Alumno,Carrera,Laboratorio,Equipo,MAC_Address,Hora_Inicio,Hora_Fin,Duracion_Minutos,Motivo\n';

    filteredSessions.forEach(s => {
      const pc = computers.find(c => c.id === s.computadora_id);
      const st = students.find(a => a.numero_control === s.numero_control);
      const lab = pc ? labs.find(l => l.id === pc.laboratorio_id) : null;

      const row = [
        s.id,
        `"${s.numero_control}"`,
        `"${st ? st.nombre : 'N/A'}"`,
        `"${st ? st.carrera : 'N/A'}"`,
        `"${lab ? lab.nombre : 'N/A'}"`,
        `"${pc ? pc.nombre_equipo : 'N/A'}"`,
        `"${pc ? pc.mac_address : 'N/A'}"`,
        `"${s.hora_inicio}"`,
        `"${s.hora_fin || 'En curso'}"`,
        s.duracion_minutos || 0,
        `"${s.motivo_fin || 'ACTIVA'}"`
      ];

      csv += row.join(',') + '\n';
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=auditoria_sesiones_ciber.csv');
    res.status(200).send(csv);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Exportar asistencia de profesores a CSV (Fase 4)
router.get('/export/attendance/csv', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, laboratorio_id, profesor_id } = req.query;

    let asistencias = await db.query('SELECT * FROM asistencias ORDER BY fecha DESC, hora_registro DESC');
    const horarios = await db.query('SELECT * FROM horarios');
    const profesores = await db.query('SELECT * FROM profesores');
    const materias = await db.query('SELECT * FROM materias');
    const labs = await db.query('SELECT * FROM laboratorios');

    // Enriquecer con datos relacionados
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
        materia_clave: mat ? mat.clave : '',
        laboratorio_id: lab ? lab.id : null,
        laboratorio_nombre: lab ? lab.nombre : 'N/A',
        hora_inicio: h ? h.hora_inicio : '',
        hora_fin: h ? h.hora_fin : '',
        grupo: h ? h.grupo : ''
      };
    });

    // Aplicar filtros
    if (fecha_inicio) enriched = enriched.filter(a => a.fecha >= fecha_inicio);
    if (fecha_fin) enriched = enriched.filter(a => a.fecha <= fecha_fin);
    if (laboratorio_id) enriched = enriched.filter(a => a.laboratorio_id === parseInt(laboratorio_id, 10));
    if (profesor_id) enriched = enriched.filter(a => a.profesor_id === parseInt(profesor_id, 10));

    let csv = '\uFEFF'; // BOM para Excel
    csv += 'Profesor,Clave_Empleado,Asignatura,Clave_Materia,Laboratorio,Grupo,Fecha,Hora_Inicio,Hora_Fin,Hora_Registro,Estado,Observaciones,Origen\n';

    enriched.forEach(a => {
      const row = [
        `"${a.profesor_nombre}"`,
        `"${a.profesor_clave}"`,
        `"${a.materia_nombre}"`,
        `"${a.materia_clave}"`,
        `"${a.laboratorio_nombre}"`,
        `"${a.grupo || 'A'}"`,
        `"${a.fecha}"`,
        `"${a.hora_inicio.slice(0, 5)}"`,
        `"${a.hora_fin.slice(0, 5)}"`,
        `"${a.hora_registro || ''}"`,
        `"${a.estado}"`,
        `"${(a.observaciones || '').replace(/"/g, '""')}"`,
        `"${a.origen_registro || ''}"`
      ];
      csv += row.join(',') + '\n';
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=asistencia_docente_ciber_${new Date().toISOString().split('T')[0]}.csv`);
    res.status(200).send(csv);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
