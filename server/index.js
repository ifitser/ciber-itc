const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const { Server } = require('socket.io');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const db = require('./config/db');
const { initSocketHandlers } = require('./sockets/socketHandler');

// Inicializar aplicación
const app = express();
const server = http.createServer(app);

// Configurar WebSockets
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  pingInterval: 10000,
  pingTimeout: 5000
});

// Compartir instancia de Socket.io con las rutas Express
app.set('io', io);

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Servir la aplicación Web de Administración y Auditoría estática
app.use(express.static(path.join(__dirname, 'public')));

// Rutas de API REST
app.use('/api/edit', require('./routes/editing').router);
app.use('/api/directory', require('./routes/directoryFiles'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/laboratorios', require('./routes/laboratories'));
app.use('/api/computers', require('./routes/computers'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/sessions', require('./routes/sessions'));
app.use('/api/horarios', require('./routes/schedules'));
app.use('/api/asistencias', require('./routes/attendance'));
app.use('/api/auditoria', require('./routes/audit'));

// Ruta de estado de salud del servidor
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    system: 'CIBER 2.0 - Control de Laboratorios por MAC',
    version: '2.0.0',
    database: db.getDriver(),
    timestamp: new Date()
  });
});

// Fallback para SPA web
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Inicializar Socket Handlers
initSocketHandlers(io);

// Puerto y arranque
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

async function bootstrap() {
  try {
    await db.initDatabase();
    // Ninguna conexión de una ejecución anterior sigue viva tras reiniciar el servidor.
    await db.query('UPDATE computadoras SET estado = ?', ['DESCONECTADA']);

    server.listen(PORT, HOST, () => {
      console.log(`
  ╔═══════════════════════════════════════════════════════════════════════╗
  ║   🚀 SERVIDOR CIBER 2.0 - CONTROL DE LABORATORIOS POR MAC            ║
  ╠═══════════════════════════════════════════════════════════════════════╣
  ║  📡 Servidor Web Activo en:     http://localhost:${PORT}               ║
  ║  🌐 Portal Web & Admin Local:   http://localhost:${PORT}               ║
  ║  🔌 Socket.io Handshake:        ws://localhost:${PORT}                 ║
  ║  💾 Base de Datos:              ${db.getDriver()}            ║
  ║  🏫 6 Laboratorios Configurados: (08:00 a 22:00 hrs)                  ║
  ╚═══════════════════════════════════════════════════════════════════════╝
      `);
    });
  } catch (error) {
    console.error('❌ Error fatal al iniciar el servidor:', error.message);
    await db.close();
    process.exitCode = 1;
  }
}

bootstrap();
