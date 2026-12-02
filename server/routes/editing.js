const express = require('express');
const db = require('../config/db');
const router = express.Router();
function fail(message, status = 400) { const error = new Error(message); error.status = status; throw error; }
function text(value, label, max, required = true) {
  if (typeof value !== 'string' || (required && !value.trim()) || value.trim().length > max) fail(`${label}: ${required ? 'obligatorio, ' : ''}máximo ${max} caracteres.`);
  return value.trim();
}
function integer(value, label, min, max) {
  if (value === '' || value === null || typeof value === 'boolean' || !['string', 'number'].includes(typeof value)) fail(`${label} inválido.`);
  const n = Number(value); if (!Number.isInteger(n) || n < min || n > max) fail(`${label} debe estar entre ${min} y ${max}.`); return n;
}
async function exists(table, id) {
  if (!(await db.query(`SELECT id FROM ${table} WHERE id = ?`, [id])).length) fail('No existe el registro seleccionado de ' + table + '.', 400);
}
async function scheduleValues(body, excludeId) {
  const row = {
    laboratorio_id: integer(body.laboratorio_id, 'Laboratorio', 1, 2147483647),
    profesor_id: integer(body.profesor_id, 'Profesor', 1, 2147483647),
    materia_id: integer(body.materia_id, 'Materia', 1, 2147483647),
    dia_semana: integer(body.dia_semana, 'Día', 1, 6),
    grupo: text(body.grupo ?? 'A', 'Grupo', 20)
  };
  for (const field of ['hora_inicio', 'hora_fin']) {
    if (typeof body[field] !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(body[field])) fail('Las horas deben tener formato HH:mm y segundos cero.');
    row[field] = body[field].slice(0, 5) + ':00';
  }
  if (row.hora_inicio < '08:00:00' || row.hora_fin > '22:00:00' || row.hora_inicio >= row.hora_fin) fail('El horario debe estar entre 08:00 y 22:00, con inicio anterior al fin.');
  await exists('laboratorios', row.laboratorio_id); await exists('profesores', row.profesor_id); await exists('materias', row.materia_id);
  // Bloquear el conjunto de horarios en MySQL; SQLite ya usa BEGIN IMMEDIATE.
  const schedules = await db.query('SELECT * FROM horarios' + (db.getDriver() === 'mysql' ? ' FOR UPDATE' : ''));
  for (const h of schedules) {
    if (h.id === excludeId || h.dia_semana !== row.dia_semana || row.hora_inicio >= h.hora_fin || row.hora_fin <= h.hora_inicio) continue;
    if (h.laboratorio_id === row.laboratorio_id) fail('Existe un traslape con otra clase de este laboratorio.', 409);
    if (h.profesor_id === row.profesor_id) fail('El profesor ya tiene otra clase en ese horario.', 409);
  }
  return row;
}
const specs = {
  alumnos: { key: 'numero_control', fields: body => ({ nombre: text(body.nombre, 'Nombre', 100), carrera: text(body.carrera ?? '', 'Carrera', 100, false), semestre: integer(body.semestre, 'Semestre', 1, 20), activo: integer(body.activo, 'Activo', 0, 1) }) },
  profesores: { key: 'id', fields: body => {
    const correo = text(body.correo ?? '', 'Correo', 100, false);
    if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) fail('Correo inválido.');
    return { clave_empleado: text(body.clave_empleado, 'Clave de empleado', 20), nombre: text(body.nombre, 'Nombre', 100), correo, telefono: text(body.telefono ?? '', 'Teléfono', 20, false), activo: integer(body.activo, 'Activo', 0, 1) };
  } },
  materias: { key: 'id', fields: body => ({ clave: text(body.clave, 'Clave', 20), nombre: text(body.nombre, 'Nombre', 100), creditos: integer(body.creditos, 'Créditos', 1, 20) }) },
  computadoras: { key: 'id', fields: body => ({ nombre_equipo: text(body.nombre_equipo, 'Nombre / número del equipo', 50), laboratorio_id: integer(body.laboratorio_id, 'Laboratorio', 1, 2147483647) }) },
  horarios: { key: 'id', fields: scheduleValues }
};
router.put('/:kind/:id', async (req, res) => {
  const { kind } = req.params; const spec = specs[kind]; if (!spec) return res.sendStatus(404);
  try {
    const id = spec.key === 'id' ? integer(req.params.id, 'ID', 1, 2147483647) : req.params.id;
    const result = await db.transaction(async () => {
      const found = await db.query(`SELECT * FROM ${kind} WHERE ${spec.key} = ?`, [id]);
      if (!found.length) fail('El registro ya no existe.', 404);
      if (kind === 'computadoras' && found[0].deleted_at) fail('El equipo fue eliminado del inventario.', 404);
      if (kind === 'alumnos' && req.body.numero_control !== undefined && req.body.numero_control !== id) fail('El número de control identifica el historial y no se puede cambiar desde esta edición.');
      if (kind === 'computadoras' && req.body.mac_address !== undefined && req.body.mac_address !== found[0].mac_address) fail('La MAC identifica el equipo y no se puede cambiar desde esta edición.');
      const values = await spec.fields(req.body, id);
      if (kind === 'computadoras') await exists('laboratorios', values.laboratorio_id);
      for (const field of ['clave_empleado', 'clave']) if (values[field] !== undefined) {
        const duplicate = await db.query(`SELECT id FROM ${kind} WHERE ${field} = ? AND id <> ?`, [values[field], id]);
        if (duplicate.length) fail('La clave ya pertenece a otro registro.', 409);
      }
      await db.query(`UPDATE ${kind} SET ${Object.keys(values).map(field => field + ' = ?').join(', ')} WHERE ${spec.key} = ?`, [...Object.values(values), id]);
      return { ...found[0], ...values };
    });
    const io = req.app.get('io');
    if (kind === 'horarios') io?.emit('schedule:updated', { action: 'UPDATED', id: result.id });
    else if (kind === 'computadoras') {
      io?.emit('pc:status_change', { mac_address: result.mac_address, estado: result.estado });
      io?.to(`pc:${result.mac_address}`).emit('client:metadata', { pc_name: result.nombre_equipo, laboratorio_id: result.laboratorio_id });
    } else { io?.emit('directory:updated'); io?.emit('schedule:updated', { action: 'DIRECTORY_UPDATED' }); }
    res.json({ success: true, message: 'Cambios guardados.', data: result });
  } catch (error) {
    const duplicate = error.code === 'ER_DUP_ENTRY' || /UNIQUE constraint failed/.test(error.message);
    res.status(duplicate ? 409 : error.status || 500).json({ success: false, message: duplicate ? 'La clave ya pertenece a otro registro.' : error.status ? error.message : 'No se pudieron guardar los cambios.' });
  }
});
module.exports = { router, scheduleValues };
