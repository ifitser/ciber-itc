# CIBER 2.0 - Sistema Multiplataforma de Control de Laboratorios, Auditoría y Asistencia

Sistema integral para el **control y bloqueo de computadoras cliente por Dirección MAC física**, autenticación de alumnos por **Número de Control**, **auditoría web de sesiones** y **gestión de horarios y asistencia docente para 6 laboratorios escolares** (de 08:00 a 22:00 hrs).

---

## 🏛️ Arquitectura del Sistema

```
                        ┌────────────────────────────────────────┐
                        │      SERVIDOR CENTRAL WEB (Node.js)     │
                        │  - API REST Express & WebSockets Hub    │
                        │  - Base de Datos MySQL (ciber_control) │
                        │  - Portal Web de Auditoría y Control   │
                        └───────────────────▲────────────────────┘
                                            │
                     Conexión saliente WSS  │  (Transparente tras NAT/Routers)
                     por Dirección MAC      │
        ┌───────────────────────────────────┴───────────────────────────────────┐
        │                                   │                                   │
┌───────▼────────┐                  ┌───────▼────────┐                  ┌───────▼────────┐
│ Cliente Kiosk  │                  │ Cliente Kiosk  │                  │ Cliente Kiosk  │
│  Lab 1 (PC-01) │                  │  Lab 2 (PC-01) │                  │  Labs 3 al 6   │
│  [Windows/OS]  │                  │   [Linux/OS]   │                  │  [Multiplat.]  │
│ Bloqueo x MAC  │                  │ Bloqueo x MAC  │                  │ Bloqueo x MAC  │
└────────────────┘                  └────────────────┘                  └────────────────┘
```

---

## 🚀 Requisitos Previos

- **Node.js** v18 o superior instalado.
- **MySQL** v8.x / MariaDB (opcional para desarrollo local; el servidor cuenta con adaptador de datos en memoria para pruebas instantáneas).

---

## 📦 Instalación Rápida

1. Clona o descarga este repositorio:
   ```bash
   cd "CIBER 2.0"
   ```

2. Instala las dependencias del servidor y simulador:
   ```bash
   cd server
   npm install
   cd ..
   npm install socket.io-client
   ```

---

## ⚙️ Configuración de Base de Datos MySQL

Edita el archivo `server/.env`:
```env
PORT=3000
HOST=0.0.0.0

# Credenciales de tu servidor MySQL
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=tu_password
DB_NAME=ciber_control
```

> **Nota:** Si ejecutas el servidor sin un servicio MySQL local activo, el sistema arrancará automáticamente en **Modo Memoria Resiliente**, precargando los 6 laboratorios, computadoras con MACs, materias, profesores y horarios de 8 a 10 para que puedas probar todas las funciones sin interrupciones.

---

## 🖥️ Cómo Ejecutar el Sistema

### 1. Iniciar el Servidor Central y Portal Web
```bash
node server/index.js
```
Abre en tu navegador: **`http://localhost:3000`**

### 2. Ejecutar el Simulador de Computadoras (6 Laboratorios con MACs Reales)
En otra terminal:
```bash
node simulator/testClients.js
```
Verás cómo 7 computadoras simuladas se conectan por WebSocket enviando su dirección MAC física y quedan listas para ser controladas desde el portal web.

### 3. Ejecutar el Cliente Kiosk Real en una PC de Laboratorio
En la computadora cliente (Windows o Linux):
1. Configura la IP o URL del servidor en `client/config.json`:
   ```json
   {
     "serverUrl": "http://IP_DEL_SERVIDOR:3000",
     "labId": 1,
     "kioskMode": true
   }
   ```
2. Instala dependencias y arranca Electron:
   ```bash
   cd client
   npm install
   npm start
   ```

---

## 🌟 Módulos y Funcionalidades Principales

### 1. 🖥️ Control de Equipos en Vivo por MAC
- Detección automática de la **Dirección MAC física** de la tarjeta de red (ignora adaptadores virtuales).
- **Bloqueo remoto instantáneo:** Cubre el 100% de la pantalla con fondo institucional de alta resolución, reloj digital y bloqueo de atajos de teclado (Alt+F4, Alt+Tab, Escape, Teclas Windows).
- **Desbloqueo por Alumno:** El estudiante introduce su **Número de Control escolar** (ej. `21210001`). El sistema valida que esté activo y que no tenga otra sesión simultánea abierta.
- **Widget flotante (HUD):** Al desbloquearse, aparece una barra flotante en la esquina superior del escritorio con el cronómetro de uso en tiempo real y el botón para **Cerrar Sesión**.
- **Mensajería administrativa:** Envío de mensajes emergentes a la pantalla del alumno (ej. aviso de cierre del laboratorio).

### 2. 📅 Horarios de los 6 Laboratorios (08:00 a 22:00 hrs)
- Matriz semanal tipo calendario con selector de **Laboratorio 1 al Laboratorio 6**.
- Bloques de horario configurables (08:00 - 10:00, 10:00 - 12:00, etc.).
- Formulario de alta rápida con validación de traslapes en el mismo laboratorio.

### 3. ✅ Pase de Lista y Asistencia Docente en Tiempo Real
- Detección automática de las clases del día actual según la fecha y hora del sistema.
- Marcado en 1 clic:
  - 🟢 **Presente**
  - 🟡 **Retardo**
  - 🔴 **Falta**
  - 🔵 **Justificado**
- Campo para observaciones (ej. motivo de retardo).
- **Sincronización bidireccional:** El marcado se refleja al instante tanto en la aplicación del Administrador local como en la web sin recargar la página.

### 4. 📊 Auditoría y Reportes de Uso
- Registro detallado de cada sesión: Alumno, Número de Control, Carrera, Computadora, Dirección MAC, Laboratorio, Hora de Inicio, Hora de Fin, Duración en minutos y Motivo de cierre.
- Buscador instantáneo por **Número de Control**.
- Filtros por Laboratorio y Fecha.
- Botón para **Exportar a CSV / Excel** para entrega de reportes a la dirección académica.

---

## 🧪 Datos de Prueba Pre-cargados

### Alumnos de Prueba (Números de Control):
- `21210001` - Carlos Eduardo Ramírez Mendoza (Ing. Sistemas Computacionales)
- `21210002` - Valeria Montserrat Gómez López (Ing. Sistemas Computacionales)
- `22210015` - Alejandro Morales Castillo (Ing. Tecnologías de la Información)
- `23210034` - Diego Antonio Hernández Flores (Ing. Inteligencia Artificial)

### Profesores Registrados:
- `DOC-101` - Dr. Roberto Galván Cruz
- `DOC-102` - Mtra. Elena Patricia Vázquez
- `DOC-103` - Ing. Marco Aurelio Soto Gil
- `DOC-104` - Dra. Carmen Jimena Morales
