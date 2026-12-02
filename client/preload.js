const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ciberClient', {
  onMetadataChanged: callback => ipcRenderer.on('client:metadata', (event, data) => callback(data)),
  getWallpaper: () => ipcRenderer.invoke('client:get_wallpaper'),
  onWallpaperChanged: callback => ipcRenderer.on('client:wallpaper', (event, data) => callback(data)),
  // Obtener datos del equipo (MAC, IP, Hostname)
  getDeviceInfo: () => ipcRenderer.invoke('client:get_device_info'),

  // Obtener estado actual de conexión al servidor central
  getConnectionStatus: () => ipcRenderer.invoke('client:get_connection_status'),

  // Escuchar cambios en la conexión al servidor (en línea / desconectado)
  onConnectionStatusChanged: (callback) => {
    ipcRenderer.on('client:connection_status', (event, data) => callback(data));
  },

  // Intentar desbloqueo por Número de Control
  loginWithControlNumber: (noControl) => ipcRenderer.invoke('client:login_student', noControl),

  // Desbloqueo técnico de mantenimiento por contraseña
  techBypass: (password) => ipcRenderer.invoke('client:tech_bypass', password),

  // Finalizar sesión activa directamente
  endSession: () => ipcRenderer.invoke('client:end_session'),

  // Diálogo nativo y finalización segura de sesión
  confirmAndEndSession: () => ipcRenderer.invoke('client:confirm_and_end_session'),

  // Escuchar eventos de cambio de bloqueo (locked: true/false)
  onLockStateChanged: (callback) => {
    ipcRenderer.on('lock:state_changed', (event, data) => callback(data));
  },

  // Escuchar mensajes emergentes enviados por el administrador
  onAlertMessage: (callback) => {
    ipcRenderer.on('client:show_alert', (event, data) => callback(data));
  },

  // Cerrar ventana o salir (modo prueba)
  exitApp: () => ipcRenderer.send('client:exit_app')
});
