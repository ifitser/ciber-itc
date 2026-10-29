const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Listar todos los horarios (con filtros opcionales de lab y día)
router.get('/', async (req, res) => {
  try {
    const { laboratorio_id, dia_semana } = req.query;
    let sql = 'SELECT * FROM horarios';
    let params = [];

    const horarios = await db.query(sql, params);
    const labs = await db.query('SELECT * FROM laboratorios');
    const profesores = await db.query('SELECT * FROM profesores');
    const materias = await db.query('SELECT * FROM materias');

    let enriched = horarios.map(h => {
      const lab = labs.find(l => l.id === h.laboratorio_id);
      const prof = profesores.find(p => p.id === h.profesor_id);
      const mat = materias.find(m => m.id === h.materia_id);

      return {
        ...h,
        laboratorio_nombre: lab ? lab.nombre : `Lab ${h.laboratorio_id}`,
        profesor_nombre: prof ? prof.nombre : 'Sin profesor asignado',
        profesor_clave: prof ? prof.clave_empleado : '',
        materia_nombre: mat ? mat.nombre : 'Sin materia asignada',
        materia_clave: mat ? mat.clave : ''
      };
    });

    if (laboratorio_id) {
      enriched = enriched.filter(h => h.laboratorio_id === parseInt(laboratorio_id, 10));
    }
    if (dia_semana) {
      enriched = enriched.filter(h => h.dia_semana === parseInt(dia_semana, 10));
    }

    // Ordenar por laboratorio, día y hora de inicio
    enriched.sort((a, b) => {
      if (a.laboratorio_id !== b.laboratorio_id) return a.laboratorio_id - b.laboratorio_id;
      if (a.dia_semana !== b.dia_semana) return a.dia_semana - b.dia_semana;
      return a.hora_inicio.localeCompare(b.hora_inicio);
    });

    res.json({ success: true, data: enriched });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Agregar nuevo horario a un laboratorio (ej. de 8 a 10)
router.post('/', async (req, res) => {
  try {
    const { laboratorio_id, profesor_id, materia_id, dia_semana, hora_inicio, hora_fin, grupo } = req.body;
    const io = req.app.get('io');

    if (!laboratorio_id || !profesor_id || !materia_id || !dia_semana || !hora_inicio || !hora_fin) {
      return res.status(400).json({
        success: false,
        message: 'Todos los campos son obligatorios: laboratorio, profesor, materia, día, hora inicio y fin.'
      });
    }

    // 1. Validar conflicto de horario en el mismo laboratorio (fórmula universal de traslape)
    const existingInLab = await db.query(
      'SELECT * FROM horarios WHERE laboratorio_id = ? AND dia_semana = ?',
      [parseInt(laboratorio_id, 10), parseInt(dia_semana, 10)]
    );

    const hasLabConflict = existingInLab.some(h => {
      const hStart = h.hora_inicio.slice(0, 5);
      const hEnd = h.hora_fin.slice(0, 5);
      const newStart = hora_inicio.slice(0, 5);
      const newEnd = hora_fin.slice(0, 5);
      return (newStart < hEnd && newEnd > hStart);
    });

    if (hasLabConflict) {
      return res.status(409).json({
        success: false,
        message: 'Existe un traslape de horario en este laboratorio para el día y horas seleccionadas.'
      });
    }

    // 2. Validar conflicto de disponibilidad del docente (no puede estar en 2 laboratorios a la vez)
    const daySchedules = await db.query(
      'SELECT * FROM horarios WHERE dia_semana = ?',
      [parseInt(dia_semana, 10)]
    );
    const labs = await db.query('SELECT * FROM laboratorios');

    const teacherConflict = daySchedules.find(h => {
      if (h.profesor_id !== parseInt(profesor_id, 10)) return false;
      const hStart = h.hora_inicio.slice(0, 5);
      const hEnd = h.hora_fin.slice(0, 5);
      const newStart = hora_inicio.slice(0, 5);
      const newEnd = hora_fin.slice(0, 5);
      return (newStart < hEnd && newEnd > hStart);
    });

    if (teacherConflict) {
      const conflictLab = labs.find(l => l.id === teacherConflict.laboratorio_id);
      const labName = conflictLab ? conflictLab.nombre : `Laboratorio ${teacherConflict.laboratorio_id}`;
      return res.status(409).json({
        success: false,
        message: `El profesor ya tiene asignada una clase en ${labName} en el horario de ${teacherConflict.hora_inicio.slice(0, 5)} a ${teacherConflict.hora_fin.slice(0, 5)} hrs.`
      });
    }

    const result = await db.query(
      'INSERT INTO horarios (laboratorio_id, profesor_id, materia_id, dia_semana, hora_inicio, hora_fin, grupo) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        parseInt(laboratorio_id, 10),
        parseInt(profesor_id, 10),
        parseInt(materia_id, 10),
        parseInt(dia_semana, 10),
        hora_inicio,
        hora_fin,
        grupo || 'A'
      ]
    );

    if (io) {
      io.emit('schedule:updated', { action: 'CREATED', id: result.insertId });
    }

    res.json({ success: true, message: 'Horario programado exitosamente.', id: result.insertId });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Eliminar un horario
router.delete('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const io = req.app.get('io');

    await db.query('DELETE FROM horarios WHERE id = ?', [id]);

    if (io) {
      io.emit('schedule:updated', { action: 'DELETED', id });
    }

    res.json({ success: true, message: 'Horario eliminado con éxito.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Listar profesores
router.get('/meta/profesores', async (req, res) => {
  try {
    const profesores = await db.query('SELECT * FROM profesores ORDER BY nombre ASC');
    res.json({ success: true, data: profesores });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Listar materias
router.get('/meta/materias', async (req, res) => {
  try {
    const materias = await db.query('SELECT * FROM materias ORDER BY nombre ASC');
    res.json({ success: true, data: materias });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Crear profesor
router.post('/meta/profesores', async (req, res) => {
  try {
    const { clave_empleado, nombre, correo, telefono } = req.body;
    if (!clave_empleado || !nombre) {
      return res.status(400).json({ success: false, message: 'Clave y nombre del profesor son obligatorios.' });
    }

    await db.query(
      'INSERT INTO profesores (clave_empleado, nombre, correo, telefono) VALUES (?, ?, ?, ?)',
      [clave_empleado.trim(), nombre.trim(), correo || '', telefono || '']
    );

    res.json({ success: true, message: 'Profesor registrado exitosamente.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Crear materia
router.post('/meta/materias', async (req, res) => {
  try {
    const { clave, nombre, creditos } = req.body;
    if (!clave || !nombre) {
      return res.status(400).json({ success: false, message: 'Clave y nombre de la materia son obligatorios.' });
    }

    await db.query(
      'INSERT INTO materias (clave, nombre, creditos) VALUES (?, ?, ?)',
      [clave.trim(), nombre.trim(), creditos || 5]
    );

    res.json({ success: true, message: 'Materia registrada exitosamente.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Eliminar profesor
router.delete('/meta/profesores/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    await db.query('DELETE FROM profesores WHERE id = ?', [id]);
    res.json({ success: true, message: 'Profesor eliminado correctamente.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Eliminar materia
router.delete('/meta/materias/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    await db.query('DELETE FROM materias WHERE id = ?', [id]);
    res.json({ success: true, message: 'Materia eliminada correctamente.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
