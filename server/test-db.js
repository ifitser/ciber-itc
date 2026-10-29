const db = require('./config/db');

async function test() {
  console.log('--- Probando inicio de Base de Datos ---');
  await db.initDatabase();
  console.log('¿Es fallback?:', db.isFallback());
  const labs = await db.query('SELECT * FROM laboratorios');
  console.log('Laboratorios cargados:', labs.length);
  const pcs = await db.query('SELECT * FROM computadoras');
  console.log('Computadoras cargadas con MACs:', pcs.length);
  const horarios = await db.query('SELECT * FROM horarios');
  console.log('Horarios 8-10 cargados:', horarios.length);
  console.log('--- Prueba completada exitosamente ---');
  process.exit(0);
}

test().catch(err => {
  console.error('Error en prueba:', err);
  process.exit(1);
});
