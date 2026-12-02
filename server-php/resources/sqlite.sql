






CREATE TABLE IF NOT EXISTS app_settings (
    setting_key VARCHAR(100) PRIMARY KEY,
    setting_value LONGTEXT NOT NULL
) ;


CREATE TABLE IF NOT EXISTS laboratorios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre VARCHAR(50) NOT NULL,
    ubicacion VARCHAR(100) DEFAULT 'Edificio de Cómputo',
    capacidad INT DEFAULT 25,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ;


CREATE TABLE IF NOT EXISTS computadoras (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mac_address VARCHAR(17) NOT NULL UNIQUE,
    nombre_equipo VARCHAR(50) NOT NULL,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    laboratorio_id INT NOT NULL,
    ip_local VARCHAR(45) DEFAULT '127.0.0.1',
    sistema_operativo VARCHAR(50) DEFAULT 'Windows',
    estado TEXT DEFAULT 'BLOQUEADA' CHECK (estado IN ('BLOQUEADA', 'EN_USO', 'DESCONECTADA')),
    ultimo_ping TIMESTAMP DEFAULT CURRENT_TIMESTAMP ,
    FOREIGN KEY (laboratorio_id) REFERENCES laboratorios(id) ON DELETE RESTRICT
) ;


CREATE TABLE IF NOT EXISTS alumnos (
    numero_control VARCHAR(20) PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    carrera VARCHAR(100) DEFAULT 'Ingeniería en Sistemas Computacionales',
    semestre INT DEFAULT 1,
    activo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ;


CREATE TABLE IF NOT EXISTS sesiones_uso (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    computadora_id INT NOT NULL,
    numero_control VARCHAR(20) NOT NULL,
    hora_inicio TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    hora_fin TIMESTAMP NULL,
    duracion_minutos INT DEFAULT 0,
    motivo_fin TEXT DEFAULT 'USUARIO' CHECK (motivo_fin IN ('USUARIO', 'ADMIN_FORZADO', 'DESCONEXION', 'TIEMPO_AGOTADO', 'CIERRE_MASIVO')),
    FOREIGN KEY (computadora_id) REFERENCES computadoras(id) ON DELETE RESTRICT,
    FOREIGN KEY (numero_control) REFERENCES alumnos(numero_control) ON DELETE RESTRICT
) ;


CREATE TABLE IF NOT EXISTS profesores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    clave_empleado VARCHAR(20) UNIQUE NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    correo VARCHAR(100),
    telefono VARCHAR(20),
    activo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ;


CREATE TABLE IF NOT EXISTS materias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    clave VARCHAR(20) UNIQUE NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    creditos INT DEFAULT 5
) ;


CREATE TABLE IF NOT EXISTS horarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    laboratorio_id INT NOT NULL,
    profesor_id INT NOT NULL,
    materia_id INT NOT NULL,
    dia_semana TINYINT NOT NULL ,
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    grupo VARCHAR(20) DEFAULT 'A',
    FOREIGN KEY (laboratorio_id) REFERENCES laboratorios(id) ON DELETE RESTRICT,
    FOREIGN KEY (profesor_id) REFERENCES profesores(id) ON DELETE RESTRICT,
    FOREIGN KEY (materia_id) REFERENCES materias(id) ON DELETE RESTRICT
) ;


CREATE TABLE IF NOT EXISTS asistencias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    horario_id INT NOT NULL,
    profesor_id INT NOT NULL,
    fecha DATE NOT NULL,
    hora_registro TIME NOT NULL,
    estado TEXT NOT NULL CHECK (estado IN ('PRESENTE', 'RETARDO', 'FALTA', 'JUSTIFICADO')),
    observaciones TEXT,
    origen_registro TEXT DEFAULT 'ADMIN_LOCAL' CHECK (origen_registro IN ('ADMIN_LOCAL', 'WEB')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (horario_id) REFERENCES horarios(id) ON DELETE RESTRICT,
    FOREIGN KEY (profesor_id) REFERENCES profesores(id) ON DELETE RESTRICT,
    UNIQUE (horario_id, fecha)
) ;


CREATE TABLE IF NOT EXISTS logs_auditoria (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo_evento VARCHAR(50) NOT NULL,
    descripcion TEXT NOT NULL,
    mac_address VARCHAR(17) NULL,
    ip_origen VARCHAR(45) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ;
