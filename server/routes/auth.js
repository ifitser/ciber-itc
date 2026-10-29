const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Validar número de control de alumno para iniciar sesión en una computadora
router.post('/validate-student', async (req, res) => {
  try {
    const { numero_control, mac_address } = req.body;

    if (!numero_control) {
      return res.status(400).json({ success: false, message: 'El número de control es requerido.' });
    }

    const students = await db.query('SELECT * FROM alumnos WHERE numero_control = ?', [String(numero_control).trim()]);

    if (!students || students.length === 0) {
      return res.status(404).json({
        success: false,
        message: `El número de control "${numero_control}" no está registrado en el sistema escolar.`
      });
    }

    const student = students[0];
    if (!student.activo) {
      return res.status(403).json({
        success: false,
        message: 'El alumno se encuentra inactivo o tiene restricciones de biblioteca/laboratorio.'
      });
    }

    // Verificar si el alumno ya tiene una sesión abierta en otra máquina
    const activeSessions = await db.query(
      'SELECT s.*, c.nombre_equipo, c.mac_address FROM sesiones_uso s JOIN computadoras c ON s.computadora_id = c.id WHERE s.numero_control = ? AND s.hora_fin IS NULL',
      [student.numero_control]
    );

    if (activeSessions && activeSessions.length > 0) {
      const currentSession = activeSessions[0];
      // Si la sesión activa no es la misma MAC, avisar
      if (mac_address && currentSession.mac_address.toLowerCase() !== mac_address.toLowerCase()) {
        return res.status(409).json({
          success: false,
          message: `El alumno ya tiene una sesión activa en el equipo ${currentSession.nombre_equipo}. Debe cerrarla primero.`,
          session: currentSession
        });
      }
    }

    res.json({
      success: true,
      message: 'Alumno validado correctamente.',
      data: {
        numero_control: student.numero_control,
        nombre: student.nombre,
        carrera: student.carrera,
        semestre: student.semestre
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Registrar un nuevo alumno (desde el admin o web)
router.post('/students', async (req, res) => {
  try {
    const { numero_control, nombre, carrera, semestre } = req.body;
    if (!numero_control || !nombre) {
      return res.status(400).json({ success: false, message: 'Número de control y nombre son requeridos.' });
    }

    await db.query(
      'INSERT INTO alumnos (numero_control, nombre, carrera, semestre) VALUES (?, ?, ?, ?)',
      [numero_control.trim(), nombre.trim(), carrera || 'Ingeniería', semestre || 1]
    );

    res.json({ success: true, message: 'Alumno registrado exitosamente.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Listar todos los alumnos
router.get('/students', async (req, res) => {
  try {
    const students = await db.query('SELECT * FROM alumnos ORDER BY nombre ASC');
    res.json({ success: true, data: students });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
