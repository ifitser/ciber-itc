# Servidor CIBER en PHP

Esta es la implementación activa del servidor. Atiende el panel administrativo, toda la API y la comunicación con los clientes Electron. No inicia Node.js ni depende de Socket.IO.

## Ejecutar en esta computadora

Abrir `start_server.bat` en la raíz del proyecto. Alternativamente:

```powershell
.runtime/php/php.exe -S 127.0.0.1:3000 -t server-php/public server-php/router.php
```

Abrir `http://localhost:3000`. `/api/health` identifica el runtime PHP y el transporte `http-polling`.

Se instaló PHP portable en `.runtime/php` sin modificar el PATH del sistema. La instalación y las dependencias se reproducen con `scripts/install-php.ps1`; Composer usa `composer.lock`. En otros sistemas se puede ejecutar `composer install` dentro de `server-php` con PHP 8.3 o superior.

Extensiones: PDO con SQLite o MySQL, mbstring, fileinfo, SimpleXML, DOM y zlib. Para respaldos locales con el comando incluido se requiere sqlite3. CSV y Excel `.xlsx` se procesan con bibliotecas PHP puras. No se requiere Node.js para instalar manualmente con Composer, iniciar el servidor, atender clientes o ejecutar sus pruebas PHP.

## Configuración y datos

El archivo privado `server-php/.env` admite `APP_ENV`, `DB_DRIVER`, `SQLITE_PATH`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` y `DB_SEED`. Las variables del proceso tienen precedencia. La zona horaria escolar es `America/Cancun`; las sesiones se guardan en UTC y se entregan con zona explícita.

SQLite usa por defecto `server-php/data/ciber.sqlite`. Se copió la base anterior y se verificaron los recuentos de todas las tablas de negocio. La base original `server/data/development.sqlite` queda intacta y se creó otro respaldo en `backups/pre-php-*.sqlite`. Desde la migración los datos nuevos se escriben exclusivamente en la copia PHP; no hay sincronización bidireccional con la base del servidor anterior.

La primera solicitud crea las tablas adicionales de conexiones, órdenes y eventos. Los esquemas base y la semilla están en `resources/`. Para una instalación nueva:

```powershell
.runtime/php/php.exe server-php/bin/console.php migrate
.runtime/php/php.exe server-php/bin/console.php seed
```

`seed` es opcional, para demostraciones, y no reemplaza registros existentes. En producción se exige MySQL y se deshabilita la siembra mediante el comando. Debe existir previamente la base y probarse la migración en una copia; MySQL no se ha validado contra un servicio real en esta entrega.

## Comunicación con las PCs

El cliente actualizado usa `client/utils/phpTransport.js`:

1. Envía un handshake HTTP a `/api/client/handshake` con MAC y datos del equipo.
2. PHP devuelve el estado inicial y un token aleatorio de conexión; la base guarda solo su hash.
3. El cliente consulta `/api/client/poll` aproximadamente cada segundo. Esto mantiene viva su presencia y entrega órdenes de bloqueo, desbloqueo, alertas y cambios de nombre/laboratorio.
4. Confirma las órdenes procesadas mediante `/api/client/ack`. Si un acuse se pierde, el cliente evita ejecutar dos veces una orden ya recibida durante esa conexión.
5. Al salir notifica `/api/client/disconnect`. Las caídas abruptas se detectan al superar 15 segundos sin consultas.

Las órdenes caducan a los 30 segundos y se descartan al iniciar una conexión nueva, que recibe el estado vigente. Una orden de bloqueo/desbloqueo más reciente sustituye órdenes de bloqueo anteriores pendientes. El panel consulta `/api/events` cada segundo y reutiliza sus manejadores de actualización.

No hay WebSocket en esta implementación: la latencia normal de una orden es aproximadamente un intervalo de consulta más el tiempo de red. Con 150 PCs, solo las consultas de los clientes generan aproximadamente 150 solicitudes por segundo; debe dimensionarse y medirse el servidor antes de desplegarlo en todos los laboratorios.

Los tokens distinguen conexiones y sustituyen conexiones duplicadas, pero el alta inicial todavía acepta una MAC declarada. No sustituyen el registro seguro de dispositivos ni la autenticación administrativa, que siguen pendientes. Los endpoints administrativos conservan el alcance de permisos del prototipo anterior.

## Funciones conservadas

- Inventario, estados reales, filtros, edición, baja lógica e historial de equipos.
- Inicio/cierre de sesiones, bloqueo individual/masivo y mensajes individuales/masivos.
- Validación de alumno activo y rechazo de sesiones simultáneas.
- Directorios de alumnos, docentes y materias; edición e importación/exportación CSV/XLSX.
- Horarios con validación de cruces; asistencia desde el calendario y vista diaria.
- Auditoría, indicadores y exportaciones CSV.
- Fondo institucional configurable, guardado en base de datos y notificado a clientes.

El cliente Electron y el simulador fueron adaptados al nuevo transporte. Las versiones anteriores basadas en Socket.IO no se conectan a PHP; deben actualizarse. Node.js sigue siendo una herramienta de desarrollo del cliente Electron, no un proceso del servidor.

## Pruebas y respaldo

```powershell
.runtime/php/php.exe server-php/tests/integration.php
node --test tests/php-transport.test.js
.runtime/php/php.exe server-php/bin/console.php backup
```

La suite PHP inicia un servidor temporal y una base aislada; verifica 61 comportamientos de API, datos y comunicación. La prueba JavaScript verifica el transporte realmente utilizado por Electron contra PHP. No opera sobre la base del usuario.

Para recuperar un respaldo SQLite, detener el servidor y señalar la copia mediante `SQLITE_PATH` o sustituir el archivo conservando antes el actual. MySQL requiere un volcado y una restauración probados por separado.

## Despliegue

El servidor integrado `php -S` es para desarrollo local. Para operación diaria usar Apache o Nginx con PHP-FPM/FastCGI y HTTPS, con el directorio público apuntando exclusivamente a `server-php/public`. La configuración, recursos, base y vendor deben permanecer fuera del document root.

Apache puede utilizar el `.htaccess` entregado. En Nginx dirigir `/api/` al front controller `public/index.php`, pasar `REQUEST_URI` original y servir los demás archivos estáticos desde `public`. Para la red de laboratorios, el servicio debe escuchar en la interfaz adecuada y el firewall permitir solo las redes previstas. Cada cliente debe tener la URL real del servidor en `client/config.json`.

## Código anterior

La carpeta `server/` se conserva como referencia y para revertir el cambio, pero no se ejecuta con el arranque principal. `npm run server:legacy` inicia explícitamente ese servidor anterior y `simulator/legacyClients.js` permite sus pruebas históricas. No ejecutar ambos sobre el mismo puerto. Si se revierte, los cambios de datos posteriores a la migración requieren una recuperación planificada.
