const { withPresence, isOnline } = require('../sockets/presence');
const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Obtener los 6 laboratorios con estadísticas en tiempo real
router.get('/', async (req, res) => {
  try {
    const labs = await db.query('SELECT * FROM laboratorios ORDER BY id ASC');
    const computers = (await db.query('SELECT * FROM computadoras WHERE deleted_at IS NULL')).map(withPresence);

    const labsWithStats = labs.map(lab => {
      const pcs = computers.filter(c => c.laboratorio_id === lab.id);
      const enUso = pcs.filter(c => c.estado === 'EN_USO').length;
      const bloqueadas = pcs.filter(c => c.estado === 'BLOQUEADA').length;
      const desconectadas = pcs.filter(c => c.estado === 'DESCONECTADA').length;

      return {
        ...lab,
        total_equipos: pcs.length,
        equipos_en_uso: enUso,
        equipos_bloqueadas: bloqueadas,
        equipos_desconectadas: desconectadas,
        disponibles: bloqueadas // Bloqueada = lista para ser usada por un alumno
      };
    });

    res.json({ success: true, data: labsWithStats });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Obtener computadoras de un laboratorio específico
router.get('/:id/computers', async (req, res) => {
  try {
    const labId = parseInt(req.params.id, 10);
    const computers = (await db.query('SELECT * FROM computadoras WHERE deleted_at IS NULL AND laboratorio_id = ? ORDER BY nombre_equipo ASC', [labId])).map(withPresence);
    res.json({ success: true, data: computers });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
