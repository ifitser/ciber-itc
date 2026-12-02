# CIBER 2.0 — Servidor PHP

El servidor activo está implementado completamente en PHP: panel administrativo, API, base de datos y comunicación con clientes.

- Iniciar: abrir `start_server.bat` o ejecutar `scripts/start-php.ps1`.
- Panel: http://localhost:3000
- Configuración: `server-php/.env` (plantilla en `server-php/.env.example`).
- Guía técnica, instalación, respaldos y despliegue: [server-php/README.md](server-php/README.md).
- Cliente: `npm run client`, con la URL del servidor en `client/config.json`.
- Pruebas del servidor: `.runtime/php/php.exe server-php/tests/integration.php`.

No se necesita un proceso Node.js para el servidor. Electron sigue usando JavaScript en las PCs. La comunicación cliente/servidor usa HTTP con consultas de órdenes cada segundo y confirmación de recepción.

La base anterior se conservó y se migró a `server-php/data/ciber.sqlite`. La carpeta `server/` queda como implementación anterior de referencia, sin formar parte del arranque principal.
