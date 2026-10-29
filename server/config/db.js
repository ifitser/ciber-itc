const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const seedData = require('./seedData');

let pool = null;
let isUsingFallback = false;

// Almacén en memoria de respaldo para desarrollo inmediato sin servidor MySQL local activo
const memoryStore = {
  laboratorios: [...seedData.laboratorios],
  computadoras: [...seedData.computadoras.map((c, i) => ({ id: i + 1, ...c, ultimo_ping: new Date() }))],
  alumnos: [...seedData.alumnos],
  profesores: [...seedData.profesores],
  materias: [...seedData.materias],
  horarios: [...seedData.horarios],
  sesiones_uso: [
    {
      id: 1,
      computadora_id: 1,
      numero_control: '21210001',
      hora_inicio: new Date(Date.now() - 45 * 60 * 1000),
      hora_fin: new Date(Date.now() - 5 * 60 * 1000),
      duracion_minutos: 40,
      motivo_fin: 'USUARIO'
    },
    {
      id: 2,
      computadora_id: 5,
      numero_control: '21210002',
      hora_inicio: new Date(Date.now() - 90 * 60 * 1000),
      hora_fin: new Date(Date.now() - 30 * 60 * 1000),
      duracion_minutos: 60,
      motivo_fin: 'USUARIO'
    }
  ],
  asistencias: [
    {
      id: 1,
      horario_id: 1,
      profesor_id: 3,
      fecha: new Date().toISOString().split('T')[0],
      hora_registro: '08:02:15',
      estado: 'PRESENTE',
      observaciones: 'Inicio de práctica de VLANs puntualmente',
      origen_registro: 'ADMIN_LOCAL'
    },
    {
      id: 2,
      horario_id: 4,
      profesor_id: 1,
      fecha: new Date().toISOString().split('T')[0],
      hora_registro: '08:14:00',
      estado: 'RETARDO',
      observaciones: 'Tráfico en acceso vehicular',
      origen_registro: 'WEB'
    }
  ],
  logs_auditoria: []
};

async function initDatabase() {
  const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  };

  try {
    console.log(`🔌 Intentando conectar con MySQL en ${dbConfig.host}:${dbConfig.port}...`);
    // Intenta conectar al servidor MySQL
    const connection = await mysql.createConnection(dbConfig);
    const dbName = process.env.DB_NAME || 'ciber_control';

    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
    await connection.end();

    // Crear el pool con la base de datos seleccionada
    pool = mysql.createPool({
      ...dbConfig,
      database: dbName,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    });

    console.log(`✅ Conexión establecida exitosamente con MySQL [${dbName}].`);
    await runMigrationsAndSeeds(pool);
    isUsingFallback = false;
  } catch (error) {
    console.warn(`\n⚠️ No se pudo conectar al servidor MySQL local (${error.code || error.message}).`);
    console.log('💡 Iniciando con ADAPTADOR RESILIENTE EN MEMORIA pre-cargado con los 6 laboratorios y horarios.');
    console.log('💡 Para conectar tu base de datos MySQL definitiva, verifica tus credenciales en server/.env\n');
    isUsingFallback = true;
  }
}

async function runMigrationsAndSeeds(dbPool) {
  // Crear tablas si no existen
  const createTablesSQL = `
    CREATE TABLE IF NOT EXISTS laboratorios (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nombre VARCHAR(50) NOT NULL,
      ubicacion VARCHAR(100) DEFAULT 'Edificio de Cómputo',
      capacidad INT DEFAULT 25,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB;

    CREATE TABLE IF NOT EXISTS computadoras (
      id INT AUTO_INCREMENT PRIMARY KEY,
      mac_address VARCHAR(17) NOT NULL UNIQUE,
      nombre_equipo VARCHAR(50) NOT NULL,
      laboratorio_id INT NOT NULL,
      ip_local VARCHAR(45) DEFAULT '127.0.0.1',
      sistema_operativo VARCHAR(50) DEFAULT 'Windows',
      estado ENUM('BLOQUEADA', 'EN_USO', 'DESCONECTADA') DEFAULT 'BLOQUEADA',
      ultimo_ping TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (laboratorio_id) REFERENCES laboratorios(id) ON DELETE CASCADE,
      INDEX idx_mac (mac_address)
    ) ENGINE=InnoDB;

    CREATE TABLE IF NOT EXISTS alumnos (
      numero_control VARCHAR(20) PRIMARY KEY,
      nombre VARCHAR(100) NOT NULL,
      carrera VARCHAR(100),
      semestre INT DEFAULT 1,
      activo BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB;

    CREATE TABLE IF NOT EXISTS profesores (
      id INT AUTO_INCREMENT PRIMARY KEY,
      clave_empleado VARCHAR(20) UNIQUE NOT NULL,
      nombre VARCHAR(100) NOT NULL,
      correo VARCHAR(100),
      telefono VARCHAR(20),
      activo BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB;

    CREATE TABLE IF NOT EXISTS materias (
      id INT AUTO_INCREMENT PRIMARY KEY,
      clave VARCHAR(20) UNIQUE NOT NULL,
      nombre VARCHAR(100) NOT NULL,
      creditos INT DEFAULT 5
    ) ENGINE=InnoDB;

    CREATE TABLE IF NOT EXISTS horarios (
      id INT AUTO_INCREMENT PRIMARY KEY,
      laboratorio_id INT NOT NULL,
      profesor_id INT NOT NULL,
      materia_id INT NOT NULL,
      dia_semana TINYINT NOT NULL,
      hora_inicio TIME NOT NULL,
      hora_fin TIME NOT NULL,
      grupo VARCHAR(20) DEFAULT 'A',
      FOREIGN KEY (laboratorio_id) REFERENCES laboratorios(id) ON DELETE CASCADE,
      FOREIGN KEY (profesor_id) REFERENCES profesores(id) ON DELETE CASCADE,
      FOREIGN KEY (materia_id) REFERENCES materias(id) ON DELETE CASCADE
    ) ENGINE=InnoDB;

    CREATE TABLE IF NOT EXISTS sesiones_uso (
      id INT AUTO_INCREMENT PRIMARY KEY,
      computadora_id INT NOT NULL,
      numero_control VARCHAR(20) NOT NULL,
      hora_inicio TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      hora_fin TIMESTAMP NULL,
      duracion_minutos INT DEFAULT 0,
      motivo_fin ENUM('USUARIO', 'ADMIN_FORZADO', 'DESCONEXION', 'TIEMPO_AGOTADO') DEFAULT 'USUARIO',
      FOREIGN KEY (computadora_id) REFERENCES computadoras(id) ON DELETE CASCADE,
      FOREIGN KEY (numero_control) REFERENCES alumnos(numero_control) ON DELETE CASCADE
    ) ENGINE=InnoDB;

    CREATE TABLE IF NOT EXISTS asistencias (
      id INT AUTO_INCREMENT PRIMARY KEY,
      horario_id INT NOT NULL,
      profesor_id INT NOT NULL,
      fecha DATE NOT NULL,
      hora_registro TIME NOT NULL,
      estado ENUM('PRESENTE', 'RETARDO', 'FALTA', 'JUSTIFICADO') NOT NULL,
      observaciones TEXT,
      origen_registro ENUM('ADMIN_LOCAL', 'WEB') DEFAULT 'ADMIN_LOCAL',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (horario_id) REFERENCES horarios(id) ON DELETE CASCADE,
      FOREIGN KEY (profesor_id) REFERENCES profesores(id) ON DELETE CASCADE
    ) ENGINE=InnoDB;
  `;

  await dbPool.query(createTablesSQL);

  // Sembrar laboratorios si está vacío
  const [labs] = await dbPool.query('SELECT COUNT(*) as total FROM laboratorios');
  if (labs[0].total === 0) {
    console.log('🌱 Sembrando datos iniciales en MySQL...');
    for (const lab of seedData.laboratorios) {
      await dbPool.query('INSERT INTO laboratorios (id, nombre, ubicacion, capacidad) VALUES (?, ?, ?, ?)', [lab.id, lab.nombre, lab.ubicacion, lab.capacidad]);
    }
    for (const al of seedData.alumnos) {
      await dbPool.query('INSERT INTO alumnos (numero_control, nombre, carrera, semestre) VALUES (?, ?, ?, ?)', [al.numero_control, al.nombre, al.carrera, al.semestre]);
    }
    for (const prof of seedData.profesores) {
      await dbPool.query('INSERT INTO profesores (id, clave_empleado, nombre, correo, telefono) VALUES (?, ?, ?, ?, ?)', [prof.id, prof.clave_empleado, prof.nombre, prof.correo, prof.telefono]);
    }
    for (const mat of seedData.materias) {
      await dbPool.query('INSERT INTO materias (id, clave, nombre, creditos) VALUES (?, ?, ?, ?)', [mat.id, mat.clave, mat.nombre, mat.creditos]);
    }
    for (const hor of seedData.horarios) {
      await dbPool.query('INSERT INTO horarios (id, laboratorio_id, profesor_id, materia_id, dia_semana, hora_inicio, hora_fin, grupo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [hor.id, hor.laboratorio_id, hor.profesor_id, hor.materia_id, hor.dia_semana, hor.hora_inicio, hor.hora_fin, hor.grupo]);
    }
    for (const pc of seedData.computadoras) {
      await dbPool.query('INSERT INTO computadoras (mac_address, nombre_equipo, laboratorio_id, ip_local, estado) VALUES (?, ?, ?, ?, ?)', [pc.mac_address, pc.nombre_equipo, pc.laboratorio_id, pc.ip_local, pc.estado]);
    }
    console.log('✨ Datos iniciales sembrados con éxito.');
  }
}

// Interfaz unificada de ejecución de consultas
async function query(sql, params = []) {
  if (!isUsingFallback && pool) {
    const [rows] = await pool.query(sql, params);
    return rows;
  }

  // Ejecutor inteligente en memoria
  return executeInMemory(sql, params);
}

function executeInMemory(sql, params = []) {
  const cleanSql = sql.trim().toUpperCase();

  if (cleanSql.startsWith('SELECT')) {
    // 1. LABORATORIOS
    if (cleanSql.includes('FROM LABORATORIOS')) {
      return memoryStore.laboratorios;
    }

    // 2. COMPUTADORAS
    if (cleanSql.includes('FROM COMPUTADORAS')) {
      if (cleanSql.includes('WHERE MAC_ADDRESS = ?')) {
        const mac = (params[0] || '').toLowerCase();
        const pc = memoryStore.computadoras.find(c => c.mac_address.toLowerCase() === mac);
        return pc ? [{ ...pc }] : [];
      }
      if (cleanSql.includes('WHERE LABORATORIO_ID = ?')) {
        const labId = parseInt(params[0], 10);
        return memoryStore.computadoras.filter(c => c.laboratorio_id === labId).map(c => ({ ...c }));
      }
      return memoryStore.computadoras.map(c => {
        const lab = memoryStore.laboratorios.find(l => l.id === c.laboratorio_id);
        return { ...c, laboratorio_nombre: lab ? lab.nombre : 'Sin Asignar' };
      });
    }

    // 3. ALUMNOS
    if (cleanSql.includes('FROM ALUMNOS')) {
      if (cleanSql.includes('WHERE NUMERO_CONTROL = ?')) {
        const num = String(params[0]).trim();
        const al = memoryStore.alumnos.find(a => String(a.numero_control).trim() === num);
        return al ? [{ ...al }] : [];
      }
      return memoryStore.alumnos.map(a => ({ ...a }));
    }

    // 4. PROFESORES
    if (cleanSql.includes('FROM PROFESORES')) {
      if (cleanSql.includes('WHERE ID = ?')) {
        const id = parseInt(params[0], 10);
        const p = memoryStore.profesores.find(prof => prof.id === id);
        return p ? [{ ...p }] : [];
      }
      return [...memoryStore.profesores].sort((a, b) => a.nombre.localeCompare(b.nombre));
    }

    // 5. MATERIAS
    if (cleanSql.includes('FROM MATERIAS')) {
      if (cleanSql.includes('WHERE ID = ?')) {
        const id = parseInt(params[0], 10);
        const m = memoryStore.materias.find(mat => mat.id === id);
        return m ? [{ ...m }] : [];
      }
      return [...memoryStore.materias].sort((a, b) => a.nombre.localeCompare(b.nombre));
    }

    // 6. HORARIOS
    if (cleanSql.includes('FROM HORARIOS')) {
      let filtered = memoryStore.horarios;

      if (cleanSql.includes('WHERE LABORATORIO_ID = ? AND DIA_SEMANA = ?')) {
        const labId = parseInt(params[0], 10);
        const day = parseInt(params[1], 10);
        filtered = filtered.filter(h => h.laboratorio_id === labId && h.dia_semana === day);
      } else if (cleanSql.includes('WHERE DIA_SEMANA = ? AND LABORATORIO_ID = ?')) {
        const day = parseInt(params[0], 10);
        const labId = parseInt(params[1], 10);
        filtered = filtered.filter(h => h.dia_semana === day && h.laboratorio_id === labId);
      } else if (cleanSql.includes('WHERE DIA_SEMANA = ?')) {
        const day = parseInt(params[0], 10);
        filtered = filtered.filter(h => h.dia_semana === day);
      } else if (cleanSql.includes('WHERE ID = ?')) {
        const id = parseInt(params[0], 10);
        filtered = filtered.filter(h => h.id === id);
      }

      return filtered.map(h => {
        const lab = memoryStore.laboratorios.find(l => l.id === h.laboratorio_id);
        const prof = memoryStore.profesores.find(p => p.id === h.profesor_id);
        const mat = memoryStore.materias.find(m => m.id === h.materia_id);
        return {
          ...h,
          laboratorio_nombre: lab ? lab.nombre : '',
          profesor_nombre: prof ? prof.nombre : '',
          materia_nombre: mat ? mat.nombre : ''
        };
      });
    }

    // 7. ASISTENCIAS
    if (cleanSql.includes('FROM ASISTENCIAS')) {
      let filtered = memoryStore.asistencias;

      if (cleanSql.includes('WHERE HORARIO_ID = ? AND FECHA = ?')) {
        const horId = parseInt(params[0], 10);
        const fecha = String(params[1]);
        filtered = filtered.filter(a => a.horario_id === horId && a.fecha === fecha);
      } else if (cleanSql.includes('WHERE FECHA = ?')) {
        const fecha = String(params[0]);
        filtered = filtered.filter(a => a.fecha === fecha);
      }

      return filtered.map(a => {
        const hor = memoryStore.horarios.find(h => h.id === a.horario_id);
        const prof = memoryStore.profesores.find(p => p.id === a.profesor_id);
        const lab = hor ? memoryStore.laboratorios.find(l => l.id === hor.laboratorio_id) : null;
        const mat = hor ? memoryStore.materias.find(m => m.id === hor.materia_id) : null;
        return {
          ...a,
          profesor_nombre: prof ? prof.nombre : '',
          laboratorio_nombre: lab ? lab.nombre : '',
          materia_nombre: mat ? mat.nombre : '',
          hora_inicio: hor ? hor.hora_inicio : '',
          hora_fin: hor ? hor.hora_fin : ''
        };
      });
    }

    // 8. SESIONES_USO
    if (cleanSql.includes('FROM SESIONES_USO')) {
      let filtered = memoryStore.sesiones_uso;
      if (cleanSql.includes('WHERE COMPUTADORA_ID = ? AND HORA_FIN IS NULL')) {
        const pcId = parseInt(params[0], 10);
        filtered = filtered.filter(s => s.computadora_id === pcId && !s.hora_fin);
      }

      return filtered.map(s => {
        const pc = memoryStore.computadoras.find(c => c.id === s.computadora_id);
        const al = memoryStore.alumnos.find(a => a.numero_control === s.numero_control);
        const lab = pc ? memoryStore.laboratorios.find(l => l.id === pc.laboratorio_id) : null;
        return {
          ...s,
          nombre_equipo: pc ? pc.nombre_equipo : 'N/A',
          mac_address: pc ? pc.mac_address : 'N/A',
          laboratorio_nombre: lab ? lab.nombre : 'N/A',
          alumno_nombre: al ? al.nombre : 'Desconocido',
          carrera: al ? al.carrera : 'N/A'
        };
      });
    }

    return [];
  }

  // INSERT INTO COMPUTADORAS
  if (cleanSql.startsWith('INSERT INTO COMPUTADORAS')) {
    const newPc = {
      id: memoryStore.computadoras.length + 1,
      mac_address: params[0],
      nombre_equipo: params[1],
      laboratorio_id: parseInt(params[2], 10),
      ip_local: params[3] || '127.0.0.1',
      sistema_operativo: params[4] || 'Windows',
      estado: params[5] || 'BLOQUEADA',
      ultimo_ping: new Date()
    };
    memoryStore.computadoras.push(newPc);
    return { insertId: newPc.id, affectedRows: 1 };
  }

  // UPDATE COMPUTADORAS
  if (cleanSql.startsWith('UPDATE COMPUTADORAS')) {
    if (cleanSql.includes('ESTADO = ?') && cleanSql.includes('MAC_ADDRESS = ?')) {
      const pc = memoryStore.computadoras.find(c => c.mac_address.toLowerCase() === (params[params.length - 1] || '').toLowerCase());
      if (pc) {
        pc.estado = params[0];
        pc.ultimo_ping = new Date();
      }
      return { affectedRows: pc ? 1 : 0 };
    }
    if (cleanSql.includes('IP_LOCAL = ?') && cleanSql.includes('MAC_ADDRESS = ?')) {
      const pc = memoryStore.computadoras.find(c => c.mac_address.toLowerCase() === (params[params.length - 1] || '').toLowerCase());
      if (pc) {
        pc.ip_local = params[0];
        pc.sistema_operativo = params[1];
        pc.ultimo_ping = new Date();
      }
      return { affectedRows: pc ? 1 : 0 };
    }
    return { affectedRows: 1 };
  }

  // INSERT INTO SESIONES_USO
  if (cleanSql.startsWith('INSERT INTO SESIONES_USO')) {
    const newSession = {
      id: memoryStore.sesiones_uso.length + 1,
      computadora_id: params[0],
      numero_control: params[1],
      hora_inicio: new Date(),
      hora_fin: null,
      duracion_minutos: 0,
      motivo_fin: 'USUARIO'
    };
    memoryStore.sesiones_uso.push(newSession);
    return { insertId: newSession.id, affectedRows: 1 };
  }

  // UPDATE SESIONES_USO
  if (cleanSql.startsWith('UPDATE SESIONES_USO')) {
    const sessionId = params[params.length - 1];
    const session = memoryStore.sesiones_uso.find(s => s.id === sessionId);
    if (session) {
      session.hora_fin = new Date();
      session.duracion_minutos = Math.max(1, Math.round((session.hora_fin - session.hora_inicio) / (1000 * 60)));
      session.motivo_fin = params[0] || 'USUARIO';
    }
    return { affectedRows: session ? 1 : 0 };
  }

  // INSERT INTO HORARIOS
  if (cleanSql.startsWith('INSERT INTO HORARIOS')) {
    const newHorario = {
      id: (memoryStore.horarios.reduce((max, h) => Math.max(max, h.id || 0), 0)) + 1,
      laboratorio_id: parseInt(params[0], 10),
      profesor_id: parseInt(params[1], 10),
      materia_id: parseInt(params[2], 10),
      dia_semana: parseInt(params[3], 10),
      hora_inicio: params[4],
      hora_fin: params[5],
      grupo: params[6] || 'A'
    };
    memoryStore.horarios.push(newHorario);
    return { insertId: newHorario.id, affectedRows: 1 };
  }

  // DELETE FROM HORARIOS
  if (cleanSql.startsWith('DELETE FROM HORARIOS')) {
    const id = parseInt(params[0], 10);
    const prevLen = memoryStore.horarios.length;
    memoryStore.horarios = memoryStore.horarios.filter(h => h.id !== id);
    return { affectedRows: prevLen - memoryStore.horarios.length };
  }

  // INSERT INTO ASISTENCIAS
  if (cleanSql.startsWith('INSERT INTO ASISTENCIAS')) {
    const newAsistencia = {
      id: (memoryStore.asistencias.reduce((max, a) => Math.max(max, a.id || 0), 0)) + 1,
      horario_id: parseInt(params[0], 10),
      profesor_id: parseInt(params[1], 10),
      fecha: params[2],
      hora_registro: params[3],
      estado: params[4],
      observaciones: params[5] || '',
      origen_registro: params[6] || 'ADMIN_LOCAL',
      created_at: new Date()
    };
    const existingIndex = memoryStore.asistencias.findIndex(a => a.horario_id === newAsistencia.horario_id && a.fecha === newAsistencia.fecha);
    if (existingIndex >= 0) {
      memoryStore.asistencias[existingIndex] = { ...memoryStore.asistencias[existingIndex], ...newAsistencia };
    } else {
      memoryStore.asistencias.push(newAsistencia);
    }
    return { insertId: newAsistencia.id, affectedRows: 1 };
  }

  // UPDATE ASISTENCIAS
  if (cleanSql.startsWith('UPDATE ASISTENCIAS')) {
    const id = parseInt(params[params.length - 1], 10);
    const asist = memoryStore.asistencias.find(a => a.id === id);
    if (asist) {
      asist.estado = params[0];
      asist.observaciones = params[1] || '';
      asist.origen_registro = params[2] || 'ADMIN_LOCAL';
      asist.hora_registro = params[3];
      return { affectedRows: 1 };
    }
    return { affectedRows: 0 };
  }

  // INSERT INTO PROFESORES
  if (cleanSql.startsWith('INSERT INTO PROFESORES')) {
    const newProf = {
      id: (memoryStore.profesores.reduce((max, p) => Math.max(max, p.id || 0), 0)) + 1,
      clave_empleado: params[0],
      nombre: params[1],
      correo: params[2] || '',
      telefono: params[3] || '',
      activo: 1
    };
    memoryStore.profesores.push(newProf);
    return { insertId: newProf.id, affectedRows: 1 };
  }

  // DELETE FROM PROFESORES
  if (cleanSql.startsWith('DELETE FROM PROFESORES')) {
    const id = parseInt(params[0], 10);
    const prevLen = memoryStore.profesores.length;
    memoryStore.profesores = memoryStore.profesores.filter(p => p.id !== id);
    return { affectedRows: prevLen - memoryStore.profesores.length };
  }

  // INSERT INTO MATERIAS
  if (cleanSql.startsWith('INSERT INTO MATERIAS')) {
    const newMat = {
      id: (memoryStore.materias.reduce((max, m) => Math.max(max, m.id || 0), 0)) + 1,
      clave: params[0],
      nombre: params[1],
      creditos: parseInt(params[2], 10) || 5
    };
    memoryStore.materias.push(newMat);
    return { insertId: newMat.id, affectedRows: 1 };
  }

  // DELETE FROM MATERIAS
  if (cleanSql.startsWith('DELETE FROM MATERIAS')) {
    const id = parseInt(params[0], 10);
    const prevLen = memoryStore.materias.length;
    memoryStore.materias = memoryStore.materias.filter(m => m.id !== id);
    return { affectedRows: prevLen - memoryStore.materias.length };
  }

  // INSERT INTO ALUMNOS
  if (cleanSql.startsWith('INSERT INTO ALUMNOS')) {
    const newAl = {
      numero_control: params[0],
      nombre: params[1],
      carrera: params[2] || 'Ing. en Sistemas Computacionales',
      semestre: parseInt(params[3], 10) || 1,
      activo: 1
    };
    memoryStore.alumnos.push(newAl);
    return { affectedRows: 1 };
  }

  return { affectedRows: 1 };
}

module.exports = {
  initDatabase,
  query,
  isFallback: () => isUsingFallback,
  memoryStore
};
