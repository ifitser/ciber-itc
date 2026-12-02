const express = require('express');
const ExcelJS = require('exceljs');
const { parse } = require('csv-parse/sync');
const db = require('../config/db');
const router = express.Router();
const specs = {
  alumnos: { key: 'numero_control', columns: ['numero_control', 'nombre', 'carrera', 'semestre', 'activo'] },
  profesores: { key: 'clave_empleado', columns: ['clave_empleado', 'nombre', 'correo', 'telefono', 'activo'] }
};
function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
function normalizeHeader(value) {
  return String(value ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '_');
}
async function readRows(buffer, filename, spec) {
  let matrix;
  if (/\.csv$/i.test(filename)) {
    const text = buffer.toString('utf8');
    const first = text.split(/\r?\n/)[0];
    matrix = parse(text, { bom: true, skip_empty_lines: true, trim: true, delimiter: first.includes(';') && !first.includes(',') ? ';' : ',', max_record_size: 20000 });
  } else if (/\.xlsx$/i.test(filename)) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const sheet = wb.worksheets[0];
    if (!sheet || sheet.rowCount > 10001 || sheet.columnCount > 30) throw Error('Excel vacío o supera 10,000 filas / 30 columnas.');
    matrix = [];
    sheet.eachRow({ includeEmpty: true }, row => {
      const values = [];
      for (let col = 1; col <= sheet.columnCount; col++) {
        const cell = row.getCell(col);
        if (cell.type === ExcelJS.ValueType.Formula) throw Error('No se permiten fórmulas; pega los datos como valores.');
        values.push(cell.text);
      }
      matrix.push(values);
    });
  } else throw Error('Selecciona un CSV UTF-8 o Excel .xlsx.');
  if (!matrix.length || matrix.length > 10001) throw Error('El archivo está vacío o supera 10,000 filas.');
  const headers = matrix.shift().map(normalizeHeader);
  if (new Set(headers).size !== headers.length) throw Error('Hay encabezados duplicados.');
  for (const key of [spec.key, 'nombre']) if (!headers.includes(key)) throw Error('Falta la columna obligatoria: ' + key);
  const seen = new Set();
  const rows = []; const errors = [];
  matrix.forEach((cells, index) => {
    if (cells.every(v => !String(v ?? '').trim())) return;
    const row = Object.fromEntries(headers.map((h, i) => [h, String(cells[i] ?? '').trim()]));
    try {
      if (!row[spec.key] || row[spec.key].length > 20 || !/^[\p{L}\p{N}._-]+$/u.test(row[spec.key])) throw Error('Identificador obligatorio, máximo 20 letras, números, puntos o guiones.');
      if (!row.nombre || row.nombre.length > 100) throw Error('Nombre obligatorio, máximo 100 caracteres.');
      if (seen.has(row[spec.key].toLowerCase())) throw Error('Identificador duplicado en el archivo.');
      seen.add(row[spec.key].toLowerCase());
      row.activo = row.activo === '' || row.activo === undefined ? 1 : Number(row.activo);
      if (![0, 1].includes(row.activo)) throw Error('activo debe ser 0 o 1.');
      if (spec.key === 'numero_control') {
        row.carrera ||= '';
        if (row.carrera.length > 100) throw Error('Carrera demasiado larga.');
        row.semestre = row.semestre ? Number(row.semestre) : 1;
        if (!Number.isInteger(row.semestre) || row.semestre < 1 || row.semestre > 20) throw Error('Semestre debe ser un entero entre 1 y 20.');
      } else {
        row.correo ||= ''; row.telefono ||= '';
        if (row.correo.length > 100 || (row.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.correo))) throw Error('Correo inválido.');
        if (row.telefono.length > 20) throw Error('Teléfono demasiado largo.');
      }
      rows.push(row);
    } catch (error) { errors.push({ fila: index + 2, mensaje: error.message }); }
  });
  if (!rows.length && !errors.length) throw Error('No hay registros para importar.');
  return { rows, errors };
}
router.get('/:kind/export', async (req, res) => {
  const spec = specs[req.params.kind];
  if (!spec) return res.sendStatus(404);
  try {
    const format = req.query.format || 'xlsx';
    if (!['csv', 'xlsx'].includes(format)) return res.status(400).json({ success: false, message: 'Formato inválido.' });
    const rows = req.query.template === '1' ? [] : await db.query('SELECT * FROM ' + req.params.kind + ' ORDER BY nombre');
    res.attachment(req.params.kind + (req.query.template === '1' ? '_plantilla' : '') + '.' + format);
    if (format === 'csv') {
      res.type('text/csv; charset=utf-8').send('\uFEFF' + [spec.columns.join(','), ...rows.map(r => spec.columns.map(c => csvCell(r[c])).join(','))].join('\r\n'));
    } else {
      const wb = new ExcelJS.Workbook(); const sheet = wb.addWorksheet(req.params.kind);
      sheet.columns = spec.columns.map(key => ({ header: key, key, width: key === 'nombre' || key === 'carrera' ? 40 : 24 }));
      rows.forEach(row => sheet.addRow(Object.fromEntries(spec.columns.map(c => [c, ['activo', 'semestre'].includes(c) ? Number(row[c] ?? 1) : String(row[c] ?? '')]))));
      sheet.getRow(1).font = { bold: true }; sheet.views = [{ state: 'frozen', ySplit: 1 }];
      sheet.autoFilter = { from: 'A1', to: { row: Math.max(1, rows.length + 1), column: spec.columns.length } };
      res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(Buffer.from(await wb.xlsx.writeBuffer()));
    }
  } catch (error) { res.status(500).json({ success: false, message: 'No se pudo exportar el directorio.' }); }
});
router.post('/:kind/import', express.raw({ type: 'application/octet-stream', limit: '5mb' }), async (req, res) => {
  const spec = specs[req.params.kind];
  if (!spec) return res.sendStatus(404);
  try {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw Error('Selecciona un archivo.');
    const filename = decodeURIComponent(req.get('X-Filename') || '');
    const { rows, errors } = await readRows(req.body, filename, spec);
    if (errors.length) return res.status(422).json({ success: false, message: 'No se importó ningún registro. Corrige las filas indicadas.', errors: errors.slice(0, 100), total_errors: errors.length });
    if (req.query.preview === '1') return res.json({ success: true, total: rows.length, preview: rows.slice(0, 5) });
    const result = await db.transaction(async () => {
      let inserted = 0, skipped = 0;
      for (const row of rows) {
        const existing = await db.query('SELECT * FROM ' + req.params.kind + ' WHERE ' + spec.key + ' = ?', [row[spec.key]]);
        if (existing.length) { skipped++; continue; }
        await db.query('INSERT INTO ' + req.params.kind + ' (' + spec.columns.join(',') + ') VALUES (' + spec.columns.map(() => '?').join(',') + ')', spec.columns.map(c => row[c]));
        inserted++;
      }
      return { inserted, skipped };
    });
    req.app.get('io')?.emit('directory:updated');
    res.json({ success: true, ...result, message: `${result.inserted} registros importados; ${result.skipped} existentes omitidos.` });
  } catch (error) { res.status(400).json({ success: false, message: error.message }); }
});
router.use((error, req, res, next) => res.status(error.status || 400).json({ success: false, message: error.type === 'entity.too.large' ? 'El archivo supera 5 MB.' : 'No se pudo leer el archivo.' }));
module.exports = router;
