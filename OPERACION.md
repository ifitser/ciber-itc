# Entorno y persistencia

## Requisitos y desarrollo

Node.js 24.16 o superior. Ejecutar `npm run install:all` para instalar las dependencias fijadas por los lockfiles. Esta versión de Node es necesaria para SQLite integrado; no se añadió una dependencia externa.

El servidor carga `server/.env`, o el archivo indicado por `ENV_FILE`. Las variables del proceso tienen precedencia. No se deben versionar archivos con secretos. El `.env` existente del usuario se conservó sin cambios.

Por defecto, fuera de producción se usa SQLite en `server/data/development.sqlite`. `SQLITE_PATH` permite elegir otro archivo; una ruta relativa se interpreta desde el directorio de ejecución. `:memory:` es exclusivamente para pruebas desechables. `DB_SEED=false` desactiva los datos de demostración. La siembra inserta registros faltantes sin reemplazar los existentes; puede reanudarse tras una interrupción. No se generan sesiones o asistencias ficticias.

Inicio: `npm run server`. La dirección de escucha se toma de HOST; para desarrollo local se recomienda `127.0.0.1`.

## Pruebas

- `npm test`: regresiones de filtros, actualizaciones, integridad referencial, unicidad de asistencia, estados permitidos, reapertura persistente y rechazo de configuraciones o conexiones inválidas en producción.
- `npm run test:integration`: inicia un servidor aislado en el puerto 33091 con SQLite desechable, ejecuta las tres suites históricas y lo cierra. Ese puerto debe estar libre.
- `npm --prefix server run seed`: siembra explícita sobre la base seleccionada. No usar datos de demostración en una base institucional.

Las pruebas de integración de fase 3 ahora usan un origen de asistencia válido (`WEB`); `TEST_SUITE` nunca perteneció al ENUM de MySQL. La fase 2 devuelve código de error si contabiliza fallos.

## MySQL y migración

Usar `DB_DRIVER=mysql`, con una base creada previamente por un operador y credenciales propias. La aplicación ya no necesita crear bases de datos. En producción configurar `NODE_ENV=production` y `DB_SEED=false`; hay una plantilla en `server/.env.production.example`. Si falla MySQL, el servidor termina con error y no sustituye la base por memoria.

`server/models/schema.sql` es la fuente del esquema. El arranque crea tablas faltantes y aplica la migración `002_integrity` registrada en `schema_migrations`: agrega el motivo CIERRE_MASIVO, exige unicidad de asistencia por horario y fecha, y sustituye borrados en cascada por RESTRICT. Si hay asistencias duplicadas, la migración falla sin borrarlas automáticamente. Revisar los duplicados y resolverlos en una copia antes de volver a ejecutar.

Las migraciones MySQL contienen DDL que no es totalmente reversible mediante una transacción. Probar SIEMPRE en una copia y guardar un volcado previo; no ejecutar por primera vez contra la única copia institucional. El usuario de migración requiere permisos DDL. En esta entrega no se conectó ni modificó la base MySQL configurada.

SQLite se crea a partir del mismo esquema, convirtiendo tipos y restricciones ENUM en CHECK. Esto elimina el intérprete parcial de SQL anterior, pero no afirma equivalencia completa entre motores: bloqueos concurrentes, zonas horarias e implementación de migraciones MySQL requieren sus propias pruebas.

Los borrados de entidades referenciadas ahora se rechazan para preservar historia. La interfaz para desactivar entidades pertenece a una entrega posterior; mientras tanto, el API puede devolver error al intentar borrar un registro referenciado.

## Respaldo y recuperación

Se creó una copia inicial de los archivos del proyecto, sin node_modules, en `C:\Users\uribe\Downloads\CIBER-backup-20261029-123627`. Contiene la configuración local y debe mantenerse privada. Git conserva un commit inicial y excluye .env, datos y dependencias.

Para respaldar SQLite, detener el servidor limpiamente antes de copiar el archivo de base de datos. Conservar la copia fuera de `server/data`; para restaurar, detener el servidor y seleccionar la copia mediante SQLITE_PATH. No copiar una base en escritura como si fuera un respaldo consistente.

No se creó un volcado MySQL: no se encontró mysqldump disponible y no se accedió al servicio del usuario. Ese respaldo y una restauración verificada siguen pendientes antes de migrar datos reales.

## Estado de las fases

- Fase 1: respaldo de archivos, Git, configuración de ejemplo, lockfiles y comandos reproducibles implementados. Pendiente respaldo/restauración MySQL.
- Fase 2: adaptador defectuoso eliminado, SQLite persistente incorporado, fuente de esquema centralizada, restricciones de conservación de historia y migración MySQL implementadas. Pruebas locales aprobadas. Pendientes validación de migración con MySQL real, paridad de concurrencia y desactivación lógica de directorios.
- Fases 3–7: pendientes. La autenticación, autorización, exclusividad de sesiones y endurecimiento del kiosco todavía no están corregidos; esta entrega no habilita uso en producción.

## Estado real de conexión

El panel, los laboratorios y los indicadores de auditoría ahora derivan la disponibilidad de conexiones Socket.IO identificadas y activas. Un registro en la base no demuestra que el cliente esté conectado. Al iniciar el servidor se restablece el estado de disponibilidad; al reconectar el cliente se restaura BLOQUEADA o EN_USO según la sesión guardada. Cerrar el cliente muestra DESCONECTADA aunque quede una sesión abierta; esta corrección no elimina ni cierra ese historial automáticamente.

Las acciones individuales de desbloqueo y mensaje se rechazan sin cliente conectado. Un bloqueo masivo no vuelve a presentar un equipo ausente como disponible. Las conexiones duplicadas de una MAC sustituyen a la anterior y su desconexión antigua no debe marcar fuera de línea a la nueva. El cliente notifica su desconexión al salir. Una pérdida abrupta de red puede tardar hasta aproximadamente 15 segundos en detectarse por el ping de Socket.IO.

Las suites de integración ahora arrancan clientes simulados para probar órdenes sobre equipos realmente conectados. La suite de regresión verifica cierre estando bloqueado/en uso, reconexión, duplicados, indicadores y rechazo de órdenes sin conexión.

## Eliminar equipos del inventario

Cada tarjeta ofrece Eliminar equipo y solicita confirmación con nombre y MAC. Solo se permite si el cliente está desconectado y no hay sesiones abiertas. La baja es lógica mediante deleted_at: retira la tarjeta, los contadores y las acciones masivas, pero conserva el registro y sus sesiones para auditoría. No se reinstala mediante la siembra ni se reactiva con un handshake o registro automático. El arranque agrega la columna a bases existentes sin borrar sus datos. No hay todavía un control de restauración en el panel.

Las pruebas verifican rechazo de baja mientras está conectado o con sesión abierta, ausencia del inventario, conservación del historial, rechazo de reconexión y persistencia de la baja tras reiniciar.

## Asistencia desde el calendario

Cada clase en Horarios ofrece Tomar asistencia. El formulario propone la fecha del día de esa clase en la semana actual de Cancún y permite elegir otra semana. Solo admite fechas que coincidan con el día de la clase, muestra el registro existente y permite corregir estado u observaciones. Los estados disponibles son Presente, Retardo, Falta y Justificado.

El guardado usa una transacción y mantiene un único registro por horario y fecha. Verifica que el docente corresponda a la clase y no reemplaza un registro histórico asociado a otro docente tras una reasignación. La consulta y registro usan fecha/hora de America/Cancun. Se emite attendance:updated para sincronizar la vista de asistencia docente y los otros paneles.
