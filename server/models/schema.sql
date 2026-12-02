-- Esquema MySQL para Sistema de Control de Laboratorios CIBER 2.0



CREATE DATABASE IF NOT EXISTS ciber_control CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ciber_control;

CREATE TABLE IF NOT EXISTS app_settings (
    setting_key VARCHAR(100) PRIMARY KEY,
    setting_value LONGTEXT NOT NULL
) ENGINE=InnoDB;

-- 1. Laboratorios (6 Laboratorios requeridos)
CREATE TABLE IF NOT EXISTS laboratorios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL,
    ubicacion VARCHAR(100) DEFAULT 'Edificio de Cómputo',
    capacidad INT DEFAULT 25,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Computadoras identificadas de manera única por Dirección MAC
CREATE TABLE IF NOT EXISTS computadoras (
    id INT AUTO_INCREMENT PRIMARY KEY,
    mac_address VARCHAR(17) NOT NULL UNIQUE,
    nombre_equipo VARCHAR(50) NOT NULL,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    laboratorio_id INT NOT NULL,
    ip_local VARCHAR(45) DEFAULT '127.0.0.1',
    sistema_operativo VARCHAR(50) DEFAULT 'Windows',
    estado ENUM('BLOQUEADA', 'EN_USO', 'DESCONECTADA') DEFAULT 'BLOQUEADA',
    ultimo_ping TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (laboratorio_id) REFERENCES laboratorios(id) ON DELETE RESTRICT,
    INDEX idx_mac (mac_address),
    INDEX idx_lab (laboratorio_id)
) ENGINE=InnoDB;

-- 3. Alumnos con Número de Control
CREATE TABLE IF NOT EXISTS alumnos (
    numero_control VARCHAR(20) PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    carrera VARCHAR(100) DEFAULT 'Ingeniería en Sistemas Computacionales',
    semestre INT DEFAULT 1,
    activo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_nocontrol (numero_control)
) ENGINE=InnoDB;

-- 4. Sesiones de Uso de Computadoras (Auditoría)
CREATE TABLE IF NOT EXISTS sesiones_uso (
    id INT AUTO_INCREMENT PRIMARY KEY,
    computadora_id INT NOT NULL,
    numero_control VARCHAR(20) NOT NULL,
    hora_inicio TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    hora_fin TIMESTAMP NULL,
    duracion_minutos INT DEFAULT 0,
    motivo_fin ENUM('USUARIO', 'ADMIN_FORZADO', 'DESCONEXION', 'TIEMPO_AGOTADO', 'CIERRE_MASIVO') DEFAULT 'USUARIO',
    FOREIGN KEY (computadora_id) REFERENCES computadoras(id) ON DELETE RESTRICT,
    FOREIGN KEY (numero_control) REFERENCES alumnos(numero_control) ON DELETE RESTRICT,
    INDEX idx_sesion_fecha (hora_inicio),
    INDEX idx_sesion_alumno (numero_control),
    INDEX idx_sesion_pc (computadora_id)
) ENGINE=InnoDB;

-- 5. Profesores
CREATE TABLE IF NOT EXISTS profesores (
    id INT AUTO_INCREMENT PRIMARY KEY,
    clave_empleado VARCHAR(20) UNIQUE NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    correo VARCHAR(100),
    telefono VARCHAR(20),
    activo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 6. Materias
CREATE TABLE IF NOT EXISTS materias (
    id INT AUTO_INCREMENT PRIMARY KEY,
    clave VARCHAR(20) UNIQUE NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    creditos INT DEFAULT 5
) ENGINE=InnoDB;

-- 7. Horarios para los 6 Laboratorios (Horarios de 08:00 a 22:00)
CREATE TABLE IF NOT EXISTS horarios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    laboratorio_id INT NOT NULL,
    profesor_id INT NOT NULL,
    materia_id INT NOT NULL,
    dia_semana TINYINT NOT NULL COMMENT '1=Lunes, 2=Martes, 3=Miercoles, 4=Jueves, 5=Viernes, 6=Sabado',
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    grupo VARCHAR(20) DEFAULT 'A',
    FOREIGN KEY (laboratorio_id) REFERENCES laboratorios(id) ON DELETE RESTRICT,
    FOREIGN KEY (profesor_id) REFERENCES profesores(id) ON DELETE RESTRICT,
    FOREIGN KEY (materia_id) REFERENCES materias(id) ON DELETE RESTRICT,
    INDEX idx_horario_lab (laboratorio_id, dia_semana)
) ENGINE=InnoDB;

-- 8. Registro de Asistencias de Profesores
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
    FOREIGN KEY (horario_id) REFERENCES horarios(id) ON DELETE RESTRICT,
    FOREIGN KEY (profesor_id) REFERENCES profesores(id) ON DELETE RESTRICT,
    UNIQUE KEY uk_asistencia_dia (horario_id, fecha),
    INDEX idx_asist_fecha (fecha)
) ENGINE=InnoDB;

-- 9. Logs generales del Sistema / Auditoría de Seguridad
CREATE TABLE IF NOT EXISTS logs_auditoria (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tipo_evento VARCHAR(50) NOT NULL,
    descripcion TEXT NOT NULL,
    mac_address VARCHAR(17) NULL,
    ip_origen VARCHAR(45) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
