const { app, BrowserWindow, ipcMain, screen, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const io = require('./utils/phpTransport');
const { getPhysicalMacAddress, normalizeMac } = require('./utils/macHelper');

// 1. Cargar Configuración Base
let config = {
  serverUrl: 'http://localhost:3000',
  labId: 1,
  kioskMode: false,
  enableDevTools: false,
  heartbeatIntervalMs: 15000,
  adminPassword: 'admin'
};

try {
  const configFile = path.join(__dirname, 'config.json');
  if (fs.existsSync(configFile)) {
    const loaded = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    config = { ...config, ...loaded };
  }
} catch (e) {
  console.warn('Usando configuración por defecto:', e.message);
}

// 2. Procesar Argumentos CLI (--kiosk, --dev, --lab=X, --server=URL, --mac=XX:...)
let cliMacOverride = null;
for (const arg of process.argv.slice(2)) {
  if (arg === '--kiosk') config.kioskMode = true;
  if (arg === '--no-kiosk') config.kioskMode = false;
  if (arg === '--dev') config.enableDevTools = true;
  if (arg.startsWith('--lab=')) config.labId = parseInt(arg.split('=')[1], 10) || config.labId;
  if (arg.startsWith('--server=')) config.serverUrl = arg.split('=')[1];
  if (arg.startsWith('--mac=')) cliMacOverride = normalizeMac(arg.split('=')[1]);
}

// Variables Globales
let lockWindow = null;
let secondaryWindows = [];
let hudWindow = null;
let socket = null;
let deviceInfo = null;
let currentSession = null;
let isLocked = true;
let isConnected = false;
let wallpaperData = null;
let wallpaperRequest = 0;
async function refreshWallpaper() {
  const request = ++wallpaperRequest;
  try {
    const response = await fetch(`${config.serverUrl}/api/settings/wallpaper/image`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return;
    const type = response.headers.get('content-type')?.split(';')[0];
    if (!['image/png', 'image/jpeg'].includes(type)) return;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 5 * 1024 * 1024 || request !== wallpaperRequest) return;
    wallpaperData = `data:${type};base64,${bytes.toString('base64')}`;
    fs.writeFileSync(path.join(app.getPath('userData'), 'wallpaper-cache.json'), JSON.stringify(wallpaperData));
    if (lockWindow && !lockWindow.isDestroyed()) lockWindow.webContents.send('client:wallpaper', wallpaperData);
  } catch (error) { console.warn('No se pudo actualizar el fondo:', error.message); }
}

// 3. Inicialización de la Aplicación
app.whenReady().then(async () => {
  try { const cached = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'wallpaper-cache.json'), 'utf8')); if (/^data:image\/(png|jpeg);base64,/.test(cached)) wallpaperData = cached; } catch {}
  // Obtener datos del hardware (filtrando adaptadores virtuales)
  deviceInfo = getPhysicalMacAddress(cliMacOverride);
  deviceInfo.hostname = os.hostname();
  deviceInfo.os = `${os.type()} ${os.release()}`;
  deviceInfo.labId = config.labId;

  console.log('═══════════════════════════════════════════════════════');
  console.log('💻 CIBER 2.0 - CLIENTE DE CONTROL DE EQUIPO');
  console.log('═══════════════════════════════════════════════════════');
  console.log(`   MAC Física:     [${deviceInfo.mac}]`);
  console.log(`   Interfaz:       ${deviceInfo.interfaceName || 'LAN'}`);
  console.log(`   IP Local:       ${deviceInfo.ip}`);
  console.log(`   Hostname:       ${deviceInfo.hostname}`);
  console.log(`   Laboratorio:    ${deviceInfo.labId}`);
  console.log(`   Modo Kiosk:     ${config.kioskMode ? 'ESTRICTO (Kiosk)' : 'DESARROLLO (Ventana)'}`);
  console.log(`   Servidor Web:   ${config.serverUrl}`);
  console.log('═══════════════════════════════════════════════════════');

  // Crear ventanas principales
  createLockWindow();
  createHudWindow();
  updateMultiMonitorLock();

  // Escuchar cambios de pantallas conectados/desconectados
  screen.on('display-added', () => updateMultiMonitorLock());
  screen.on('display-removed', () => updateMultiMonitorLock());
  screen.on('display-metrics-changed', () => updateMultiMonitorLock());

  // Conectar WebSockets
  initSocketConnection();
});

// 4. Ventana de Bloqueo Principal (Pantalla Primaria)
function createLockWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { x, y, width, height } = primaryDisplay.bounds;

  lockWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    fullscreen: true,
    kiosk: config.kioskMode,
    alwaysOnTop: true,
    frame: false,
    skipTaskbar: true,
    backgroundColor: '#080c14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  lockWindow.loadFile(path.join(__dirname, 'src', 'lockscreen.html'));

  if (config.enableDevTools) {
    lockWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // Supresión de atajos de escape en modo bloqueo
  lockWindow.webContents.on('before-input-event', (event, input) => {
    if (isLocked) {
      if (
        (input.alt && input.key.toLowerCase() === 'f4') ||
        (input.alt && input.key.toLowerCase() === 'tab') ||
        (input.control && input.key.toLowerCase() === 'w') ||
        input.key === 'Escape' ||
        input.key === 'F11' ||
        (input.key === 'F12' && !config.enableDevTools)
      ) {
        event.preventDefault();
      }
    }
  });

  lockWindow.on('close', (e) => {
    if (isLocked && config.kioskMode) {
      e.preventDefault();
    }
  });

  // Re-enfocar automáticamente si pierde foco mientras esté bloqueado
  lockWindow.on('blur', () => {
    if (isLocked && config.kioskMode) {
      setTimeout(() => {
        if (lockWindow && !lockWindow.isDestroyed() && isLocked) {
          lockWindow.focus();
          lockWindow.setAlwaysOnTop(true, 'screen-saver');
        }
      }, 50);
    }
  });
}

// 5. Soporte Multimonitor: Bloquear pantallas secundarias
function updateMultiMonitorLock() {
  // Limpiar ventanas secundarias previas
  for (const win of secondaryWindows) {
    if (win && !win.isDestroyed()) {
      win.close();
    }
  }
  secondaryWindows = [];

  if (!isLocked) return;

  const primaryDisplay = screen.getPrimaryDisplay();
  const allDisplays = screen.getAllDisplays();

  for (const display of allDisplays) {
    if (display.id === primaryDisplay.id) continue;

    const { x, y, width, height } = display.bounds;
    const secWin = new BrowserWindow({
      x,
      y,
      width,
      height,
      fullscreen: true,
      kiosk: config.kioskMode,
      alwaysOnTop: true,
      frame: false,
      skipTaskbar: true,
      backgroundColor: '#05070c',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    // Cargar contenido simple de bloqueo para pantallas secundarias
    const blackoutHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <style>
          body {
            margin: 0;
            background: #05070c;
            color: #94a3b8;
            font-family: sans-serif;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            height: 100vh;
            user-select: none;
            cursor: none;
          }
          .icon { font-size: 4rem; margin-bottom: 1rem; }
          h2 { color: #00d2ff; margin-bottom: 0.5rem; font-weight: 600; }
          p { font-size: 1.1rem; opacity: 0.8; }
        </style>
      </head>
      <body>
        <div class="icon">🔒</div>
        <h2>PANTALLA SECUNDARIA BLOQUEADA</h2>
        <p>Inicia sesión en la pantalla principal para utilizar el equipo.</p>
      </body>
      </html>
    `;
    secWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(blackoutHtml)}`);
    secondaryWindows.push(secWin);
  }
}

function destroySecondaryWindows() {
  for (const win of secondaryWindows) {
    if (win && !win.isDestroyed()) {
      win.close();
    }
  }
  secondaryWindows = [];
}

// 6. Ventana Flotante de Sesión Activa (HUD)
function createHudWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width } = primaryDisplay.workAreaSize;

  hudWindow = new BrowserWindow({
    width: 540,
    height: 70,
    x: width - 560,
    y: 16,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  hudWindow.loadFile(path.join(__dirname, 'src', 'hud.html'));

  if (config.enableDevTools) {
    // Para depurar el HUD si es necesario
  }
}

// 7. Conexión HTTP con el servidor PHP
function initSocketConnection() {
  console.log(`🔌 Conectando con servidor en ${config.serverUrl}...`);

  socket = io(config.serverUrl, {
    reconnection: true,
    reconnectionDelay: 2500,
    reconnectionDelayMax: 5000,
    reconnectionAttempts: Infinity
  });

  socket.on('connect', () => {
    refreshWallpaper();
    isConnected = true;
    console.log('✅ Conectado exitosamente al servidor central.');
    broadcastConnectionStatus(true);

    // Handshake: Registrar la computadora con su MAC física real
    socket.emit('client:handshake', {
      mac_address: deviceInfo.mac,
      hostname: deviceInfo.hostname,
      ip_local: deviceInfo.ip,
      sistema_operativo: deviceInfo.os,
      lab_id: config.labId
    });
  });

  socket.on('disconnect', () => {
    isConnected = false;
    console.warn('⚠️ Desconectado del servidor central.');
    broadcastConnectionStatus(false);
  });
  socket.on('settings:wallpaper', () => refreshWallpaper());
  socket.on('client:metadata', data => {
    deviceInfo.labId = data.laboratorio_id;
    deviceInfo.pcName = data.pc_name;
    if (lockWindow && !lockWindow.isDestroyed()) lockWindow.webContents.send('client:metadata', data);
  });

  socket.on('connect_error', (err) => {
    isConnected = false;
    broadcastConnectionStatus(false);
  });

  // Estado inicial enviado por el servidor
  socket.on('client:init_state', (data) => {
    deviceInfo.labId = data.laboratorio_id;
    deviceInfo.pcName = data.pc_name;
    if (lockWindow && !lockWindow.isDestroyed()) lockWindow.webContents.send('client:metadata', data);
    console.log('📋 Estado inicial recibido del servidor:', data);
    if (data.locked) {
      applyLockState(true);
    } else {
      currentSession = data.active_session;
      applyLockState(false, data.active_session);
    }
  });

  // Orden remota de bloqueo o desbloqueo
  socket.on('lock:set', (data) => {
    console.log('🔔 Orden recibida lock:set:', data);
    if (data.locked) {
      currentSession = null;
      applyLockState(true);
    } else {
      currentSession = {
        session_id: data.session_id,
        student: data.student,
        start_time: data.start_time || new Date()
      };
      applyLockState(false, currentSession);
    }
  });

  // Alerta emergente desde el administrador
  socket.on('client:alert', (data) => {
    console.log('📢 Alerta del admin:', data);
    if (lockWindow && !lockWindow.isDestroyed()) {
      lockWindow.webContents.send('client:show_alert', data);
    }
    if (hudWindow && !hudWindow.isDestroyed()) {
      hudWindow.webContents.send('client:show_alert', data);
    }
  });

  // Heartbeat periódico
  setInterval(() => {
    if (socket && socket.connected) {
      socket.emit('client:heartbeat', { mac_address: deviceInfo.mac });
    }
  }, config.heartbeatIntervalMs);
}

function broadcastConnectionStatus(status) {
  const payload = { connected: status, serverUrl: config.serverUrl };
  if (lockWindow && !lockWindow.isDestroyed()) {
    lockWindow.webContents.send('client:connection_status', payload);
  }
  if (hudWindow && !hudWindow.isDestroyed()) {
    hudWindow.webContents.send('client:connection_status', payload);
  }
}

// 8. Control del Estado de Bloqueo / Desbloqueo
function applyLockState(locked, sessionData = null) {
  isLocked = locked;

  if (locked) {
    // MODO BLOQUEADO
    if (hudWindow && !hudWindow.isDestroyed()) {
      hudWindow.hide();
    }
    if (lockWindow && !lockWindow.isDestroyed()) {
      lockWindow.show();
      lockWindow.setAlwaysOnTop(true, 'screen-saver');
      lockWindow.focus();
      lockWindow.webContents.send('lock:state_changed', { locked: true });
    }
    updateMultiMonitorLock();
  } else {
    // MODO DESBLOQUEADO (Alumno en sesión)
    destroySecondaryWindows();
    if (lockWindow && !lockWindow.isDestroyed()) {
      lockWindow.hide();
      lockWindow.setAlwaysOnTop(false);
    }
    if (hudWindow && !hudWindow.isDestroyed()) {
      hudWindow.show();
      hudWindow.setAlwaysOnTop(true, 'floating');
      hudWindow.webContents.send('lock:state_changed', {
        locked: false,
        session: sessionData
      });
    }
  }
}

// 9. Manejadores IPC
ipcMain.handle('client:get_device_info', () => deviceInfo);
ipcMain.handle('client:get_wallpaper', () => wallpaperData);

ipcMain.handle('client:get_connection_status', () => ({
  connected: isConnected,
  serverUrl: config.serverUrl
}));

// Desbloqueo solicitado por el alumno ingresando su No. Control
ipcMain.handle('client:login_student', async (event, noControl) => {
  try {
    const res = await fetch(`${config.serverUrl}/api/sessions/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mac_address: deviceInfo.mac,
        numero_control: noControl
      })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return { success: false, message: 'No se pudo contactar al servidor central.' };
  }
});

// Desbloqueo técnico de emergencia por contraseña
ipcMain.handle('client:tech_bypass', async (event, password) => {
  const expected = config.adminPassword || 'admin123';
  if (password === expected) {
    // Desbloqueo de mantenimiento concedido
    currentSession = {
      session_id: 0,
      student: {
        nombre: 'Mantenimiento Técnico',
        numero_control: 'TECNICO',
        carrera: 'Sistemas / Laboratorios'
      },
      start_time: new Date()
    };
    applyLockState(false, currentSession);
    return { success: true };
  }
  return { success: false, message: 'Contraseña de administrador incorrecta.' };
});

// Confirmación nativa y fin de sesión
ipcMain.handle('client:confirm_and_end_session', async () => {
  const result = await dialog.showMessageBox(hudWindow || lockWindow, {
    type: 'question',
    buttons: ['Cancelar', 'Cerrar Sesión'],
    defaultId: 1,
    cancelId: 0,
    title: 'Finalizar Sesión',
    message: '¿Deseas cerrar tu sesión de uso ahora?',
    detail: 'Al confirmar, el equipo se bloqueará y el tiempo quedará registrado en el sistema.'
  });

  if (result.response === 1) {
    return await endActiveSession('USUARIO');
  }
  return { success: false, cancelled: true };
});

ipcMain.handle('client:end_session', async () => {
  return await endActiveSession('USUARIO');
});

async function endActiveSession(motivo = 'USUARIO') {
  try {
    const res = await fetch(`${config.serverUrl}/api/sessions/end`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mac_address: deviceInfo.mac,
        session_id: currentSession ? currentSession.session_id : null,
        motivo
      })
    });
    const json = await res.json();
    applyLockState(true);
    return json;
  } catch (err) {
    // Si falla la red, forzar bloqueo local por seguridad del laboratorio
    applyLockState(true);
    return { success: true };
  }
}

ipcMain.on('client:exit_app', async () => {
  await socket?.disconnect();
  app.exit(0);
});

app.on('before-quit', () => socket?.disconnect());

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
