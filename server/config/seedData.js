// Datos iniciales de prueba y arranque para los 6 laboratorios y horarios de 08:00 a 22:00 hrs
const seedData = {
  laboratorios: [
    { id: 1, nombre: 'Laboratorio 1', ubicacion: 'Edif. Sistemas - Planta Baja (Redes y Telecomunicaciones)', capacidad: 25 },
    { id: 2, nombre: 'Laboratorio 2', ubicacion: 'Edif. Sistemas - Planta Baja (Desarrollo de Software)', capacidad: 25 },
    { id: 3, nombre: 'Laboratorio 3', ubicacion: 'Edif. Sistemas - 1er Piso (Bases de Datos y Big Data)', capacidad: 30 },
    { id: 4, nombre: 'Laboratorio 4', ubicacion: 'Edif. Sistemas - 1er Piso (Inteligencia Artificial y Robótica)', capacidad: 25 },
    { id: 5, nombre: 'Laboratorio 5', ubicacion: 'Edif. Posgrado - Sala A (Ciberseguridad y Forense)', capacidad: 20 },
    { id: 6, nombre: 'Laboratorio 6', ubicacion: 'Edif. Posgrado - Sala B (Sistemas Embebidos y Cloud)', capacidad: 20 }
  ],

  alumnos: [
    { numero_control: '21210001', nombre: 'Carlos Eduardo Ramírez Mendoza', carrera: 'Ing. Sistemas Computacionales', semestre: 7 },
    { numero_control: '21210002', nombre: 'Valeria Montserrat Gómez López', carrera: 'Ing. Sistemas Computacionales', semestre: 7 },
    { numero_control: '22210015', nombre: 'Alejandro Morales Castillo', carrera: 'Ing. Tecnologías de la Información', semestre: 5 },
    { numero_control: '22210028', nombre: 'María Fernanda Ruiz Ortiz', carrera: 'Ing. en Ciberseguridad', semestre: 5 },
    { numero_control: '23210034', nombre: 'Diego Antonio Hernández Flores', carrera: 'Ing. Inteligencia Artificial', semestre: 3 },
    { numero_control: '23210045', nombre: 'Sofía Isabel Nava Delgado', carrera: 'Ing. Sistemas Computacionales', semestre: 3 },
    { numero_control: '24210050', nombre: 'Mateo Sebastián Sánchez Torres', carrera: 'Ing. Sistemas Computacionales', semestre: 1 },
    { numero_control: '20210099', nombre: 'Ana Paulina Domínguez Vega', carrera: 'Ing. en Ciberseguridad', semestre: 9 }
  ],

  profesores: [
    { id: 1, clave_empleado: 'DOC-101', nombre: 'Dr. Roberto Galván Cruz', correo: 'rgalvan@universidad.edu.mx', telefono: '555-0101' },
    { id: 2, clave_empleado: 'DOC-102', nombre: 'Mtra. Elena Patricia Vázquez', correo: 'evazquez@universidad.edu.mx', telefono: '555-0102' },
    { id: 3, clave_empleado: 'DOC-103', nombre: 'Ing. Marco Aurelio Soto Gil', correo: 'msoto@universidad.edu.mx', telefono: '555-0103' },
    { id: 4, clave_empleado: 'DOC-104', nombre: 'Dra. Carmen Jimena Morales', correo: 'cmorales@universidad.edu.mx', telefono: '555-0104' },
    { id: 5, clave_empleado: 'DOC-105', nombre: 'Mtro. Javier Ignacio Medina', correo: 'jmedina@universidad.edu.mx', telefono: '555-0105' },
    { id: 6, clave_empleado: 'DOC-106', nombre: 'Ing. Claudia Beatriz Peña', correo: 'cpena@universidad.edu.mx', telefono: '555-0106' },
    { id: 7, clave_empleado: 'DOC-107', nombre: 'Dr. Fernando Ruiz Sandoval', correo: 'fruiz@universidad.edu.mx', telefono: '555-0107' },
    { id: 8, clave_empleado: 'DOC-108', nombre: 'Mtra. Andrea Sofía Beltrán', correo: 'abeltran@universidad.edu.mx', telefono: '555-0108' },
    { id: 9, clave_empleado: 'DOC-109', nombre: 'Mtra. Karla Daniela Rivas', correo: 'krivas@universidad.edu.mx', telefono: '555-0109' },
    { id: 10, clave_empleado: 'DOC-110', nombre: 'Dr. Alejandro Vega Mondragón', correo: 'avega@universidad.edu.mx', telefono: '555-0110' }
  ],

  materias: [
    { id: 1, clave: 'ISC-401', nombre: 'Programación Web Fullstack', creditos: 5 },
    { id: 2, clave: 'ISC-402', nombre: 'Redes y Enrutamiento Cisco', creditos: 5 },
    { id: 3, clave: 'ISC-501', nombre: 'Bases de Datos Distribuidas', creditos: 5 },
    { id: 4, clave: 'ISC-502', nombre: 'Inteligencia Artificial y ML', creditos: 5 },
    { id: 5, clave: 'ISC-601', nombre: 'Seguridad en Redes y Criptografía', creditos: 5 },
    { id: 6, clave: 'ISC-602', nombre: 'Sistemas Operativos y Kernel Linux', creditos: 5 },
    { id: 7, clave: 'ISC-701', nombre: 'Computación en la Nube y DevOps', creditos: 5 },
    { id: 8, clave: 'ISC-702', nombre: 'Internet de las Cosas (IoT)', creditos: 5 },
    { id: 9, clave: 'ISC-801', nombre: 'Ciberinteligencia y Forense', creditos: 5 },
    { id: 10, clave: 'ISC-802', nombre: 'Microservicios y Kubernetes', creditos: 5 }
  ],

  // Horarios de 08:00 a 22:00 hrs para los 6 laboratorios (Lunes=1 a Sábado=6)
  // Cuidadosamente balanceados sin traslapes de aula ni choques de profesor
  horarios: [
    // ═════════════════════════════════════════════════════════════
    // LABORATORIO 1: Redes y Telecomunicaciones
    // ═════════════════════════════════════════════════════════════
    { id: 1,  laboratorio_id: 1, profesor_id: 3, materia_id: 2, dia_semana: 1, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '1A' },
    { id: 2,  laboratorio_id: 1, profesor_id: 3, materia_id: 2, dia_semana: 3, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '1A' },
    { id: 3,  laboratorio_id: 1, profesor_id: 3, materia_id: 2, dia_semana: 5, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '1A' },
    { id: 4,  laboratorio_id: 1, profesor_id: 7, materia_id: 5, dia_semana: 1, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '1B' },
    { id: 5,  laboratorio_id: 1, profesor_id: 7, materia_id: 5, dia_semana: 3, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '1B' },
    { id: 6,  laboratorio_id: 1, profesor_id: 3, materia_id: 2, dia_semana: 2, hora_inicio: '14:00:00', hora_fin: '16:00:00', grupo: '1C' },
    { id: 7,  laboratorio_id: 1, profesor_id: 3, materia_id: 2, dia_semana: 4, hora_inicio: '14:00:00', hora_fin: '16:00:00', grupo: '1C' },
    { id: 8,  laboratorio_id: 1, profesor_id: 7, materia_id: 5, dia_semana: 2, hora_inicio: '18:00:00', hora_fin: '20:00:00', grupo: '1N' },
    { id: 9,  laboratorio_id: 1, profesor_id: 7, materia_id: 5, dia_semana: 4, hora_inicio: '18:00:00', hora_fin: '20:00:00', grupo: '1N' },
    { id: 10, laboratorio_id: 1, profesor_id: 8, materia_id: 7, dia_semana: 1, hora_inicio: '20:00:00', hora_fin: '22:00:00', grupo: '1N' },
    { id: 11, laboratorio_id: 1, profesor_id: 3, materia_id: 2, dia_semana: 6, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '1S' },
    { id: 12, laboratorio_id: 1, profesor_id: 7, materia_id: 5, dia_semana: 6, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '1S' },

    // ═════════════════════════════════════════════════════════════
    // LABORATORIO 2: Desarrollo de Software y Web
    // ═════════════════════════════════════════════════════════════
    { id: 13, laboratorio_id: 2, profesor_id: 1, materia_id: 1, dia_semana: 1, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '2A' },
    { id: 14, laboratorio_id: 2, profesor_id: 1, materia_id: 1, dia_semana: 3, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '2A' },
    { id: 15, laboratorio_id: 2, profesor_id: 1, materia_id: 1, dia_semana: 5, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '2A' },
    { id: 16, laboratorio_id: 2, profesor_id: 8, materia_id: 7, dia_semana: 2, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '2B' },
    { id: 17, laboratorio_id: 2, profesor_id: 8, materia_id: 7, dia_semana: 4, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '2B' },
    { id: 18, laboratorio_id: 2, profesor_id: 1, materia_id: 1, dia_semana: 1, hora_inicio: '12:00:00', hora_fin: '14:00:00', grupo: '2C' },
    { id: 19, laboratorio_id: 2, profesor_id: 1, materia_id: 1, dia_semana: 3, hora_inicio: '12:00:00', hora_fin: '14:00:00', grupo: '2C' },
    { id: 20, laboratorio_id: 2, profesor_id: 1, materia_id: 1, dia_semana: 2, hora_inicio: '16:00:00', hora_fin: '18:00:00', grupo: '2D' },
    { id: 21, laboratorio_id: 2, profesor_id: 1, materia_id: 1, dia_semana: 4, hora_inicio: '16:00:00', hora_fin: '18:00:00', grupo: '2D' },
    { id: 22, laboratorio_id: 2, profesor_id: 8, materia_id: 7, dia_semana: 3, hora_inicio: '18:00:00', hora_fin: '20:00:00', grupo: '2N' },
    { id: 23, laboratorio_id: 2, profesor_id: 8, materia_id: 7, dia_semana: 5, hora_inicio: '18:00:00', hora_fin: '20:00:00', grupo: '2N' },
    { id: 24, laboratorio_id: 2, profesor_id: 8, materia_id: 7, dia_semana: 2, hora_inicio: '20:00:00', hora_fin: '22:00:00', grupo: '2N' },
    { id: 25, laboratorio_id: 2, profesor_id: 1, materia_id: 1, dia_semana: 6, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '2S' },

    // ═════════════════════════════════════════════════════════════
    // LABORATORIO 3: Bases de Datos y Big Data
    // ═════════════════════════════════════════════════════════════
    { id: 26, laboratorio_id: 3, profesor_id: 2, materia_id: 3, dia_semana: 2, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '3A' },
    { id: 27, laboratorio_id: 3, profesor_id: 2, materia_id: 3, dia_semana: 4, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '3A' },
    { id: 28, laboratorio_id: 3, profesor_id: 2, materia_id: 3, dia_semana: 1, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '3B' },
    { id: 29, laboratorio_id: 3, profesor_id: 2, materia_id: 3, dia_semana: 3, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '3B' },
    { id: 30, laboratorio_id: 3, profesor_id: 2, materia_id: 3, dia_semana: 5, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '3B' },
    { id: 31, laboratorio_id: 3, profesor_id: 5, materia_id: 3, dia_semana: 2, hora_inicio: '14:00:00', hora_fin: '16:00:00', grupo: '3C' },
    { id: 32, laboratorio_id: 3, profesor_id: 5, materia_id: 3, dia_semana: 4, hora_inicio: '14:00:00', hora_fin: '16:00:00', grupo: '3C' },
    { id: 33, laboratorio_id: 3, profesor_id: 5, materia_id: 3, dia_semana: 1, hora_inicio: '16:00:00', hora_fin: '18:00:00', grupo: '3D' },
    { id: 34, laboratorio_id: 3, profesor_id: 5, materia_id: 3, dia_semana: 3, hora_inicio: '16:00:00', hora_fin: '18:00:00', grupo: '3D' },
    { id: 35, laboratorio_id: 3, profesor_id: 2, materia_id: 3, dia_semana: 5, hora_inicio: '18:00:00', hora_fin: '20:00:00', grupo: '3N' },
    { id: 36, laboratorio_id: 3, profesor_id: 2, materia_id: 3, dia_semana: 3, hora_inicio: '20:00:00', hora_fin: '22:00:00', grupo: '3N' },
    { id: 37, laboratorio_id: 3, profesor_id: 2, materia_id: 3, dia_semana: 6, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '3S' },

    // ═════════════════════════════════════════════════════════════
    // LABORATORIO 4: Inteligencia Artificial y Robótica
    // ═════════════════════════════════════════════════════════════
    { id: 38, laboratorio_id: 4, profesor_id: 4, materia_id: 4, dia_semana: 1, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '4A' },
    { id: 39, laboratorio_id: 4, profesor_id: 4, materia_id: 4, dia_semana: 3, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '4A' },
    { id: 40, laboratorio_id: 4, profesor_id: 4, materia_id: 4, dia_semana: 5, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '4A' },
    { id: 41, laboratorio_id: 4, profesor_id: 4, materia_id: 4, dia_semana: 2, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '4B' },
    { id: 42, laboratorio_id: 4, profesor_id: 4, materia_id: 4, dia_semana: 4, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '4B' },
    { id: 43, laboratorio_id: 4, profesor_id: 4, materia_id: 4, dia_semana: 1, hora_inicio: '14:00:00', hora_fin: '16:00:00', grupo: '4C' },
    { id: 44, laboratorio_id: 4, profesor_id: 4, materia_id: 4, dia_semana: 3, hora_inicio: '14:00:00', hora_fin: '16:00:00', grupo: '4C' },
    { id: 45, laboratorio_id: 4, profesor_id: 10, materia_id: 4, dia_semana: 2, hora_inicio: '18:00:00', hora_fin: '20:00:00', grupo: '4N' },
    { id: 46, laboratorio_id: 4, profesor_id: 10, materia_id: 4, dia_semana: 4, hora_inicio: '18:00:00', hora_fin: '20:00:00', grupo: '4N' },
    { id: 47, laboratorio_id: 4, profesor_id: 10, materia_id: 4, dia_semana: 4, hora_inicio: '20:00:00', hora_fin: '22:00:00', grupo: '4N' },
    { id: 48, laboratorio_id: 4, profesor_id: 4, materia_id: 4, dia_semana: 6, hora_inicio: '12:00:00', hora_fin: '14:00:00', grupo: '4S' },

    // ═════════════════════════════════════════════════════════════
    // LABORATORIO 5: Ciberseguridad y Forense
    // ═════════════════════════════════════════════════════════════
    { id: 49, laboratorio_id: 5, profesor_id: 9, materia_id: 9, dia_semana: 2, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '5A' },
    { id: 50, laboratorio_id: 5, profesor_id: 9, materia_id: 9, dia_semana: 4, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '5A' },
    { id: 51, laboratorio_id: 5, profesor_id: 9, materia_id: 5, dia_semana: 1, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '5B' },
    { id: 52, laboratorio_id: 5, profesor_id: 9, materia_id: 5, dia_semana: 3, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '5B' },
    { id: 53, laboratorio_id: 5, profesor_id: 5, materia_id: 5, dia_semana: 2, hora_inicio: '16:00:00', hora_fin: '18:00:00', grupo: '5C' },
    { id: 54, laboratorio_id: 5, profesor_id: 5, materia_id: 5, dia_semana: 4, hora_inicio: '16:00:00', hora_fin: '18:00:00', grupo: '5C' },
    { id: 55, laboratorio_id: 5, profesor_id: 9, materia_id: 9, dia_semana: 5, hora_inicio: '18:00:00', hora_fin: '20:00:00', grupo: '5N' },
    { id: 56, laboratorio_id: 5, profesor_id: 9, materia_id: 9, dia_semana: 5, hora_inicio: '20:00:00', hora_fin: '22:00:00', grupo: '5N' },
    { id: 57, laboratorio_id: 5, profesor_id: 9, materia_id: 9, dia_semana: 6, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '5S' },

    // ═════════════════════════════════════════════════════════════
    // LABORATORIO 6: Sistemas Embebidos, IoT y Cloud
    // ═════════════════════════════════════════════════════════════
    { id: 58, laboratorio_id: 6, profesor_id: 6, materia_id: 6, dia_semana: 1, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '6A' },
    { id: 59, laboratorio_id: 6, profesor_id: 6, materia_id: 6, dia_semana: 3, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '6A' },
    { id: 60, laboratorio_id: 6, profesor_id: 6, materia_id: 8, dia_semana: 2, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '6B' },
    { id: 61, laboratorio_id: 6, profesor_id: 6, materia_id: 8, dia_semana: 4, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '6B' },
    { id: 62, laboratorio_id: 6, profesor_id: 6, materia_id: 6, dia_semana: 1, hora_inicio: '14:00:00', hora_fin: '16:00:00', grupo: '6C' },
    { id: 63, laboratorio_id: 6, profesor_id: 6, materia_id: 6, dia_semana: 3, hora_inicio: '14:00:00', hora_fin: '16:00:00', grupo: '6C' },
    { id: 64, laboratorio_id: 6, profesor_id: 6, materia_id: 8, dia_semana: 2, hora_inicio: '18:00:00', hora_fin: '20:00:00', grupo: '6N' },
    { id: 65, laboratorio_id: 6, profesor_id: 6, materia_id: 8, dia_semana: 4, hora_inicio: '18:00:00', hora_fin: '20:00:00', grupo: '6N' },
    { id: 66, laboratorio_id: 6, profesor_id: 6, materia_id: 6, dia_semana: 6, hora_inicio: '08:00:00', hora_fin: '10:00:00', grupo: '6S' },
    { id: 67, laboratorio_id: 6, profesor_id: 10, materia_id: 10, dia_semana: 6, hora_inicio: '10:00:00', hora_fin: '12:00:00', grupo: '6S' },
    { id: 68, laboratorio_id: 6, profesor_id: 10, materia_id: 10, dia_semana: 6, hora_inicio: '20:00:00', hora_fin: '22:00:00', grupo: '6N' }
  ],

  // Computadoras pre-registradas en los 6 laboratorios
  computadoras: [
    // Lab 1
    { mac_address: '00:1A:2B:01:01:01', nombre_equipo: 'LAB1-PC01', laboratorio_id: 1, ip_local: '192.168.10.101', estado: 'BLOQUEADA' },
    { mac_address: '00:1A:2B:01:01:02', nombre_equipo: 'LAB1-PC02', laboratorio_id: 1, ip_local: '192.168.10.102', estado: 'BLOQUEADA' },
    { mac_address: '00:1A:2B:01:01:03', nombre_equipo: 'LAB1-PC03', laboratorio_id: 1, ip_local: '192.168.10.103', estado: 'BLOQUEADA' },
    { mac_address: '00:1A:2B:01:01:04', nombre_equipo: 'LAB1-PC04', laboratorio_id: 1, ip_local: '192.168.10.104', estado: 'BLOQUEADA' },

    // Lab 2
    { mac_address: '00:1A:2B:02:02:01', nombre_equipo: 'LAB2-PC01', laboratorio_id: 2, ip_local: '192.168.20.101', estado: 'BLOQUEADA' },
    { mac_address: '00:1A:2B:02:02:02', nombre_equipo: 'LAB2-PC02', laboratorio_id: 2, ip_local: '192.168.20.102', estado: 'BLOQUEADA' },
    { mac_address: '00:1A:2B:02:02:03', nombre_equipo: 'LAB2-PC03', laboratorio_id: 2, ip_local: '192.168.20.103', estado: 'BLOQUEADA' },

    // Lab 3
    { mac_address: '00:1A:2B:03:03:01', nombre_equipo: 'LAB3-PC01', laboratorio_id: 3, ip_local: '192.168.30.101', estado: 'BLOQUEADA' },
    { mac_address: '00:1A:2B:03:03:02', nombre_equipo: 'LAB3-PC02', laboratorio_id: 3, ip_local: '192.168.30.102', estado: 'BLOQUEADA' },

    // Lab 4
    { mac_address: '00:1A:2B:04:04:01', nombre_equipo: 'LAB4-PC01', laboratorio_id: 4, ip_local: '192.168.40.101', estado: 'BLOQUEADA' },
    { mac_address: '00:1A:2B:04:04:02', nombre_equipo: 'LAB4-PC02', laboratorio_id: 4, ip_local: '192.168.40.102', estado: 'BLOQUEADA' },

    // Lab 5
    { mac_address: '00:1A:2B:05:05:01', nombre_equipo: 'LAB5-PC01', laboratorio_id: 5, ip_local: '192.168.50.101', estado: 'BLOQUEADA' },

    // Lab 6
    { mac_address: '00:1A:2B:06:06:01', nombre_equipo: 'LAB6-PC01', laboratorio_id: 6, ip_local: '192.168.60.101', estado: 'BLOQUEADA' }
  ]
};

module.exports = seedData;
