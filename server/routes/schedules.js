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
    const id = await db.transaction(async () => {
      const values = await require('./editing').scheduleValues(req.body);
      const result = await db.query('INSERT INTO horarios (' + Object.keys(values).join(',') + ') VALUES (' + Object.keys(values).map(() => '?').join(',') + ')', Object.values(values));
      return result.insertId;
    });
    req.app.get('io')?.emit('schedule:updated', { action: 'CREATED', id });
    res.json({ success: true, message: 'Horario programado exitosamente.', id });
  } catch (error) { res.status(error.status || 500).json({ success: false, message: error.status ? error.message : 'No se pudo guardar el horario.' }); }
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
