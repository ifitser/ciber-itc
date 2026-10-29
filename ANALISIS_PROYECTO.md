# Análisis técnico de CIBER 2.0

Fecha: 29 de octubre de 2026.

## Dictamen

El proyecto es un prototipo funcional de administración de laboratorios escolares. Integra panel web, API, comunicación en tiempo real, cliente Electron, horarios, asistencia docente y reportes CSV. Tiene suficiente implementación para demostraciones y para continuar su desarrollo, pero todavía no reúne condiciones para operar como sistema seguro de control de acceso ni como fuente confiable de registros institucionales.

Las prioridades son autenticar administradores y dispositivos, corregir la integridad de sesiones y datos, unificar el comportamiento de persistencia y cerrar las vías de salida del cliente. Añadir funcionalidades visuales antes de resolver estos puntos aumentaría el alcance sin resolver los riesgos centrales.

## Alcance de la revisión

- Revisión de los archivos fuente de servidor, panel web, cliente, simulador, scripts de inicio, configuración de ejemplo, esquema SQL y pruebas.
- Comprobación sintáctica de 22 archivos JavaScript: sin errores.
- Ejecución de las tres suites existentes contra un servidor temporal en `127.0.0.1`, con puerto alternativo y conexión MySQL deliberadamente dirigida a un puerto sin servicio para usar exclusivamente memoria.
- Verificaciones adicionales de sesiones, bloqueo masivo y validación de entradas en otra instancia temporal.
- Los servidores temporales se cerraron al terminar. No se modificó la lógica de la aplicación ni se usó la base MySQL configurada del usuario.
- No se ejecutó la interfaz gráfica de Electron ni se verificaron visualmente el panel o el funcionamiento real de atajos del sistema operativo. No se probaron MySQL, carga concurrente, instalación en Linux ni despliegue con TLS. Los defectos específicos de MySQL señalados abajo proceden de lectura del código.
- No se realizó una auditoría de vulnerabilidades publicadas de las dependencias; este informe no afirma que una versión concreta esté libre de ellas.

## Arquitectura y alcance funcional

| Componente | Implementación | Evaluación |
|---|---|---|
| Servidor | Node.js, Express y Socket.IO | Separación básica por rutas; falta capa de servicios y autorización |
| Persistencia | MySQL mediante mysql2; alternativa en memoria | Dos comportamientos diferentes, con errores de equivalencia |
| Panel administrativo | HTML, CSS y JavaScript sin framework | Cubre equipos, horarios, asistencia, auditoría y directorios |
| Cliente de laboratorio | Electron, preload con IPC, pantalla de bloqueo y HUD | Funcionalidad implementada; aislamiento del renderer configurado, pero bloqueo eludible |
| Identificación de equipos | MAC declarada en handshake y detección local de interfaces | Útil como identificador; no prueba identidad ni posesión del dispositivo |
| Simulador | Siete clientes Socket.IO | Útil para verificar comunicación, sin demostrar seguridad ni control del SO |
| Pruebas | Scripts de fases 2, 3 y 4 | Cubren flujos básicos; varias verificaciones comprueban respuesta, no efecto |

Datos iniciales: 6 laboratorios, 13 computadoras, 8 alumnos, 10 profesores, 10 materias y 68 horarios. La comprobación de traslapes de docente en los horarios iniciales no encontró conflictos.

El flujo principal es: Electron detecta una MAC, se registra por Socket.IO, solicita inicio mediante REST y recibe la orden de desbloqueo por socket. El panel consulta REST y recarga información cuando recibe eventos. No hay un administrador de escritorio independiente: el panel administrativo es la aplicación web.

## Hallazgos críticos

### 1. Administración y datos sin autenticación ni autorización

Referencias: `server/index.js`, `server/routes/computers.js`, `server/routes/auth.js`, `server/routes/schedules.js`, `server/routes/attendance.js`, `server/sockets/socketHandler.js`.

Las rutas se montan sin middleware de autenticación. Un cliente con acceso de red al servidor puede consultar alumnos y reportes, registrar entidades, borrar profesores y materias, modificar asistencias y ordenar bloqueos o desbloqueos. `admin:subscribe` tampoco valida identidad. Los eventos administrativos se emiten con `io.emit`, por lo que no quedan restringidos a la sala `admins`.

El servidor escucha por defecto en `0.0.0.0`; CORS permite cualquier origen. Las variables `JWT_SECRET` y `ADMIN_PASSWORD` del archivo de ejemplo no implementan protección: las rutas no las utilizan para autenticar administradores.

Acción: introducir usuarios administrativos, roles, sesiones autenticadas, autorización en cada operación y autenticación separada para dispositivos. Restringir los eventos por rol y sala. CORS no sustituye la autorización.

### 2. El modo kiosco conserva una salida sin contraseña

Referencias: `client/src/lockscreen.html:89`, `client/src/lockscreen.js`, `client/preload.js`, `client/main.js:479`.

El botón “Salir” está presente en el HTML, llama a `exitApp` y termina en `app.exit(0)`. No existe comprobación de modo de desarrollo, contraseña o autorización en ese IPC. La prevención del evento `close` en modo kiosco no protege esta salida explícita.

Además, la contraseña técnica predeterminada en `main.js` es `admin`, y `config.json` no la reemplaza. No hay límite de intentos ni registro de uso del acceso técnico.

Acción: limitar la salida de prueba a desarrollo y verificar autorización en el proceso principal. Configurar credenciales técnicas propias y registrar su uso. Para un kiosco resistente, complementar Electron con restricciones del sistema operativo y de la cuenta del alumno.

### 3. El inicio de sesión omite las reglas de elegibilidad

Referencias: `server/routes/sessions.js:6`, `server/routes/auth.js:6`, `client/main.js`.

`/api/sessions/start` comprueba que el alumno exista, pero no verifica `activo` ni impide sesiones en otros equipos. La validación más estricta vive en `/api/auth/validate-student`, que el cliente Electron no llama para iniciar sesión. Añadir esa llamada en el cliente por sí sola tampoco protegería la API: las reglas deben ejecutarse dentro de la operación de inicio.

Confirmado: el mismo alumno inició sesión en dos MAC diferentes y ambas solicitudes devolvieron HTTP 200. No hay transacción o mecanismo de exclusión que preserve la unicidad ante solicitudes concurrentes.

En memoria, los alumnos iniciales carecen de la propiedad `activo`; `/validate-student` los considera inactivos. Se confirmó HTTP 403 para un alumno precargado. En MySQL ese campo tiene valor predeterminado verdadero, lo que genera otra diferencia entre modos.

Acción: centralizar inicio, elegibilidad y cierre en un servicio transaccional, con reglas explícitas de una sesión activa por alumno y equipo.

## Hallazgos de alta prioridad

### 4. El adaptador en memoria no reproduce las consultas SQL

Referencia: `server/config/db.js:230` en adelante.

La implementación interpreta consultas por coincidencias parciales de texto. No soporta de forma general filtros, actualizaciones, ordenamientos, restricciones o borrados en cascada. Una operación no reconocida puede devolver `affectedRows: 1` sin realizar cambios.

Problemas concretos:

- `GET /api/sessions/active` devuelve también sesiones finalizadas: el filtro genérico `WHERE hora_fin IS NULL` no se aplica. Confirmado antes de iniciar sesiones nuevas.
- Las consultas de sesiones por alumno o por ID no aplican esos filtros en memoria. Esto afecta validación y cierre por identificador.
- Las actualizaciones de sesiones por `computadora_id` se interpretan como búsquedas por ID de sesión. Pueden cerrar una sesión equivocada o ninguna; en algunos casos también asignar un motivo incorrecto.
- `UPDATE computadoras ... WHERE id = ?`, usado por bloqueo masivo, no actualiza el equipo.
- La consulta de laboratorio por ID devuelve la lista completa; el detalle de una PC puede mostrar el nombre del primer laboratorio.
- El autorregistro de PC desde `/sessions/start` usa una lista de columnas distinta de la que presupone el adaptador; `EN_USO` se interpreta como IP.
- La eliminación de profesores, materias u horarios no reproduce las cascadas de MySQL.

Confirmado: después de iniciar sesiones en dos PCs del laboratorio 1 y pedir bloqueo masivo, la API respondió éxito, pero ambas PCs continuaron con estado `EN_USO` en la consulta posterior.

Acción: sustituir el intérprete parcial de SQL por repositorios con métodos explícitos y pruebas de contrato para ambos motores, o usar una base persistente de desarrollo con semántica coherente.

### 5. El bloqueo masivo usa un motivo inexistente en MySQL

Referencias: `server/routes/computers.js:120`, `server/config/db.js:172`, `server/models/schema.sql`.

La ruta envía `CIERRE_MASIVO`, pero el ENUM admite únicamente `USUARIO`, `ADMIN_FORZADO`, `DESCONEXION` y `TIEMPO_AGOTADO`. Si la actualización afecta sesiones, su resultado depende del modo SQL: puede fallar o almacenar un valor inválido con advertencia. No se verificó ejecutando MySQL.

No hay transacción alrededor del cierre de sesiones y la actualización de todos los equipos. Una falla puede dejar un bloqueo parcial.

Acción: alinear el catálogo de motivos y definir la atomicidad o el resultado por equipo de las operaciones masivas.

### 6. Caída de MySQL provoca cambio automático a datos efímeros

Referencia: `server/config/db.js:62`.

El arranque captura tanto errores de conexión como errores de creación de tablas o siembra y continúa con datos precargados en RAM. Los cambios de esa ejecución se pierden al reiniciar. No hay reconciliación posterior con MySQL ni respaldo persistente del modo memoria.

La decisión resulta cómoda en demostraciones, pero en operación puede aparentar disponibilidad mientras se registra información en un almacén temporal. Además, la siembra completa depende de que no exista ningún laboratorio: una siembra interrumpida puede dejar otras tablas incompletas sin reparación automática.

Acción: seleccionar explícitamente el modo de desarrollo; en producción exigir persistencia disponible, migraciones verificadas y respaldos recuperables.

### 7. MAC y sockets no tienen prueba de identidad

Referencia: `server/sockets/socketHandler.js`.

El servidor acepta la MAC que declara el cliente y lo agrega a su sala antes de terminar las validaciones. Otra conexión puede declarar la misma MAC y recibir órdenes o información de sesión. No se exige secreto, certificado o token de dispositivo. También se permite repetir el handshake sin abandonar salas previas.

El mapa de sockets guarda una sola conexión por MAC, pero no expulsa duplicados ni verifica que la desconexión corresponda a la conexión vigente antes de eliminar la entrada.

Acción: registrar dispositivos con credenciales propias, validar cada handshake y definir una política para conexiones duplicadas y reconexiones.

### 8. Estado de conexión, bloqueo y sesión pueden divergir

Referencias: `server/sockets/socketHandler.js:114`, `client/main.js:285`, `server/routes/computers.js`.

La desconexión no cierra la sesión y conserva `EN_USO` cuando el equipo estaba ocupado. El handshake emite un estado inicial, pero no restablece de forma general el campo `estado` almacenado. El heartbeat no establece una política de caducidad de sesiones ni de equipos ausentes.

En memoria, la actualización de desconexión con un literal SQL tampoco está implementada. En el cliente, perder la conexión no cambia el bloqueo local. Las órdenes REST devuelven éxito sin confirmar recepción o aplicación por el dispositivo, por lo que no prueban que una PC física haya obedecido.

Acción: separar conexión, bloqueo y sesión; reconciliar al reconectar y confirmar comandos con identificador, acuse y timeout.

### 9. Validación de horarios y asistencias incompleta

Referencias: `server/routes/schedules.js`, `server/routes/attendance.js`.

Confirmado: se aceptó un horario con `dia_semana: 9`, inicio `23:00` y fin `01:00`, aunque el producto declara días escolares y operación de 08:00 a 22:00. También se aceptó una asistencia con estado `INVENTADO` y profesor 999 para un horario existente.

Faltan validaciones de formato y rango, existencia de referencias, correspondencia entre profesor y horario y valores permitidos de estado y origen. Las verificaciones de traslape existen, pero el patrón consultar y después insertar también permite carreras entre solicitudes concurrentes.

Acción: validar todos los contratos en el servidor y reforzar reglas con restricciones y transacciones de base de datos.

### 10. Interpolación insegura en eventos HTML

Referencia: `server/public/js/app.js:477-489`.

Aunque existe `escapeHtml` y se usa en muchos textos, `nombre_equipo` y MAC se interpolan sin protección en atributos `onclick`. Un nombre con apóstrofo puede romper el manejador; entradas manipuladas pueden introducir JavaScript o atributos HTML. El nombre puede llegar mediante registro de equipo o handshake sin autenticación.

Acción: usar `addEventListener` y mantener los datos fuera de cadenas de código y HTML. Incorporar una política de contenido compatible con esa implementación.

## Otros problemas relevantes

- **Esquema duplicado:** `schema.sql` y el DDL dentro de `db.js` difieren. El arranque no crea `logs_auditoria`, ni la unicidad `(horario_id, fecha)` presente en el SQL, ni todos sus índices. `CREATE TABLE IF NOT EXISTS` no migra tablas existentes.
- **Auditoría de uso frente a auditoría administrativa:** hay historial de sesiones, pero no un registro efectivo de quién ordenó bloqueos, borró entidades o cambió asistencias. El almacén `logs_auditoria` no tiene un flujo de escritura implementado.
- **Eliminación de historia:** los `ON DELETE CASCADE` de MySQL permiten que borrar profesores o materias elimine horarios y asistencias relacionadas; borrar alumnos o PCs elimina sesiones. Conviene desactivar entidades y preservar la evidencia histórica.
- **Cierre de sesiones:** `/sessions/end` acepta simultáneamente MAC e ID sin verificar que correspondan al mismo equipo. Tampoco evita reescribir el cierre de una sesión ya finalizada. Las rutas SQL de cierre no actualizan `duracion_minutos`; los reportes calculan a veces la diferencia, mientras los KPIs suman el campo almacenado y pueden mostrar cero o cifras inconsistentes.
- **Fechas:** se mezcla fecha UTC con horas y días de semana locales. En Cancún, después de las 19:00 la fecha UTC corresponde al día siguiente; esto puede desplazar “hoy”, filtros y asistencia. Con mysql2 sin normalizar fechas, las comparaciones directas entre `DATE` y cadenas del historial también necesitan verificación.
- **Calendario:** la matriz muestra únicamente clases que cubren por completo bloques fijos de dos horas. Una clase de 09:00 a 10:00 puede existir en la API y aparecer como “Libre” en la matriz.
- **HUD:** tras confirmar el cierre, el botón queda deshabilitado; al recibir una nueva sesión no vuelve a habilitarse. La segunda sesión puede quedarse sin cierre mediante ese botón.
- **Órdenes fuera de orden:** el desbloqueo se aplica con retraso de 700 ms sin cancelar el temporizador si llega un bloqueo posterior. Esa carrera puede volver a desbloquear el cliente tras una orden de bloqueo.
- **Cierre sin red:** el cliente bloquea localmente pero devuelve éxito aun si no pudo cerrar la sesión en el servidor. Al reconectar, el servidor puede restaurar la sesión que quedó abierta.
- **CSV:** varias columnas no escapan comillas internas y no se neutralizan valores interpretables como fórmulas por hojas de cálculo. Los filtros de exportación no incluyen todos los filtros de la tabla; por ejemplo, la búsqueda por alumno y el estado no se envían al exportar sesiones.
- **Escalabilidad:** múltiples endpoints cargan tablas completas y realizan relaciones con `find` por registro. Faltan paginación, filtrado SQL y agregaciones consistentes. Cada evento puede recargar auditoría y equipos para todos los paneles conectados.
- **Dependencias externas del panel:** fuentes de Google y `lucide@latest` desde CDN dificultan reproducir exactamente la interfaz y operar completamente sin Internet.
- **Transporte:** el servidor crea HTTP, no HTTPS. La referencia del README a WSS exige una terminación TLS externa que no se entrega configurada.
- **Instalación:** `server/package.json` declara `seed: node scripts/seed.js`, pero ese archivo no existe. El README no documenta de forma completa las operaciones y limitaciones implementadas.
- **Entrega:** no se encontró configuración de empaquetado, instalador, arranque automático del cliente, servicio del servidor, CI o estrategia de actualización. La carpeta revisada no contiene un repositorio Git.

## Resultados de pruebas y calidad de cobertura

| Verificación | Resultado |
|---|---|
| Sintaxis JavaScript | 22 archivos, sin errores |
| Suite fase 2 | 12 comprobaciones aprobadas |
| Suite fase 3 | 23 comprobaciones aprobadas |
| Suite fase 4 | 15 pruebas aprobadas |
| Sesiones simultáneas del mismo alumno | Permitidas: defecto confirmado |
| Endpoint de sesiones activas al arrancar | Incluye dos sesiones finalizadas: defecto confirmado |
| Validación de alumno inicial | Rechazado como inactivo en memoria: defecto confirmado |
| Estado después de bloqueo masivo | Dos equipos permanecen EN_USO: defecto confirmado |
| Horario con día y horas inválidos | Aceptado: defecto confirmado |
| Asistencia con estado y profesor inválidos | Aceptada: defecto confirmado |

Las 50 comprobaciones aprobadas demuestran que los flujos básicos responden, pero no que los efectos sean correctos. En particular:

- Fase 4 valida la respuesta del bloqueo masivo sin comprobar después el estado de cada PC y sesión.
- La prueba de conflicto de profesor de fase 3 recibe un conflicto de laboratorio; por ello no aísla realmente la regla del docente.
- Fase 2 contabiliza fallos sin terminar con código distinto de cero por ese contador. Además, si el handshake expira, la promesa se resuelve sin registrar necesariamente el fallo correspondiente.
- No hay cobertura de concurrencia, suplantación de dispositivo, autorización, equivalencia MySQL/memoria, recuperación tras desconexión ni flujos visuales de varias sesiones consecutivas.

## Aspectos bien encaminados

- Separación comprensible entre servidor, cliente y simulador.
- Consultas parametrizadas para la mayoría de los valores recibidos.
- `contextIsolation: true` y `nodeIntegration: false` en las ventanas Electron.
- API preload explícita, aunque sus operaciones aún necesitan controles de autorización.
- Soporte de monitores secundarios y reconocimiento de adaptadores virtuales.
- Validación básica de traslapes de laboratorio y docente.
- Panel con filtros, estados, directorios, reportes y actualización por eventos.
- Datos iniciales suficientes para probar los seis laboratorios, sin conflictos de docente detectados.
- Pruebas de integración existentes que sirven como base para una suite más rigurosa.

## Orden propuesto de trabajo

1. **Control de acceso:** autenticar administradores y dispositivos; proteger REST, sockets e IPC de salida; eliminar credenciales técnicas predeterminadas.
2. **Integridad:** centralizar reglas de sesiones, validar entradas, asegurar correspondencia MAC/sesión y corregir carreras y órdenes pendientes.
3. **Persistencia:** elegir una fuente fiable para desarrollo y operación, introducir migraciones, alinear motivos y restricciones, preservar historial y quitar el fallback automático de producción.
4. **Pruebas de comportamiento:** comprobar efectos persistidos, rechazo de operaciones inválidas, concurrencia, reconexión, bloqueo masivo y paridad de motores.
5. **Operación:** TLS, servicio, respaldos, restauración, logs administrativos, empaquetado y actualización controlada del cliente.
6. **Experiencia y rendimiento:** corregir HUD, calendario, exportaciones y fechas; después paginar y optimizar consultas y recargas.

## Criterio de preparación para uso real

Antes de operar un laboratorio real, debe demostrarse que un usuario no autenticado no puede administrar ni consultar información personal; un dispositivo no puede hacerse pasar por otro; el inicio impide alumnos inactivos y sesiones simultáneas; el bloqueo funciona tanto en el cliente como en la base; los registros sobreviven reinicios; la asistencia conserva integridad e historial; y las reconexiones no reabren sesiones cerradas. Estas condiciones todavía no están verificadas o están contradichas por los defectos descritos.
