// Sintetizador de audio nativo Web Audio API (no requiere archivos externos)
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playUnlockChime() {
  try {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.35);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.36);
    });
  } catch (e) {
    // Silencioso si no hay dispositivo de audio
  }
}

function playErrorBuzzer() {
  try {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.25);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  } catch (e) {}
}

function playAlertChime() {
  try {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    [880, 659.25].forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + i * 0.15);
      gain.gain.exponentialRampToValueAtTime(0.25, now + i * 0.15 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.15 + 0.45);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.15);
      osc.stop(now + i * 0.15 + 0.46);
    });
  } catch (e) {}
}

document.addEventListener('DOMContentLoaded', async () => {
  window.ciberClient?.onMetadataChanged(data => {
    document.getElementById('deviceHostLabel').textContent = `${data.pc_name} (Lab ${data.laboratorio_id})`;
  });
  const applyWallpaper = data => {
    if (typeof data === 'string' && /^data:image\/(png|jpeg);base64,/.test(data)) document.querySelector('.wallpaper-bg').style.backgroundImage = `url("${data}")`;
  };
  if (window.ciberClient) {
    window.ciberClient.onWallpaperChanged(applyWallpaper);
    applyWallpaper(await window.ciberClient.getWallpaper());
  }
  initClock();
  await loadDeviceInfo();
  await initConnectionMonitoring();
  setupEventListeners();
  setupAdminBypass();
});

// Reloj digital en vivo
function initClock() {
  const clockEl = document.getElementById('clockTime');
  function update() {
    const now = new Date();
    clockEl.textContent = now.toLocaleTimeString('es-MX', { hour12: false });
  }
  update();
  setInterval(update, 1000);
}

// Cargar datos de hardware detectados por Electron (MAC física y Hostname)
async function loadDeviceInfo() {
  if (window.ciberClient) {
    try {
      const info = await window.ciberClient.getDeviceInfo();
      if (info) {
        document.getElementById('deviceMacLabel').textContent = `MAC: ${info.mac}`;
        document.getElementById('deviceHostLabel').textContent = `${info.pcName || info.hostname || 'PC'} (Lab ${info.labId || 1})`;
      }
    } catch (e) {
      console.warn('Error leyendo device info:', e);
    }
  }
}

// Monitoreo del estado de conexión con el Servidor Central Web
async function initConnectionMonitoring() {
  if (window.ciberClient) {
    try {
      const status = await window.ciberClient.getConnectionStatus();
      updateConnectionBadge(status && status.connected);
    } catch (e) {
      updateConnectionBadge(false);
    }

    window.ciberClient.onConnectionStatusChanged((data) => {
      updateConnectionBadge(data && data.connected);
    });
  }
}

function updateConnectionBadge(connected) {
  const tag = document.getElementById('connTag');
  const label = document.getElementById('connTagLabel');
  if (!tag || !label) return;

  if (connected) {
    tag.classList.remove('offline');
    label.textContent = 'En Línea';
  } else {
    tag.classList.add('offline');
    label.textContent = 'Sin Conexión';
  }
}

function setupEventListeners() {
  const form = document.getElementById('unlockForm');
  const input = document.getElementById('controlNumberInput');
  const btnUnlock = document.getElementById('btnUnlock');
  const btnExit = document.getElementById('btnExitSimulated');

  // Submit de inicio de sesión por Número de Control
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const noControl = input.value.trim();

    if (!noControl) {
      playErrorBuzzer();
      showAlert('Por favor ingresa tu número de control.', 'error');
      input.focus();
      return;
    }

    btnUnlock.disabled = true;
    btnUnlock.innerHTML = '<span>Verificando alumno...</span>';

    if (window.ciberClient) {
      try {
        const res = await window.ciberClient.loginWithControlNumber(noControl);
        if (res && res.success) {
          playUnlockChime();
          const studentName = res.student ? res.student.nombre : '';
          showAlert(`¡Bienvenido/a ${studentName}! Desbloqueando equipo...`, 'success');
          input.value = '';
        } else {
          playErrorBuzzer();
          showAlert(res ? res.message : 'Número de control no registrado en el sistema.', 'error');
          input.focus();
          input.select();
        }
      } catch (err) {
        playErrorBuzzer();
        showAlert('Error de comunicación con el servidor central.', 'error');
      } finally {
        btnUnlock.disabled = false;
        btnUnlock.innerHTML = '<span>Iniciar Sesión y Desbloquear</span> <span class="arrow-icon">&rarr;</span>';
      }
    } else {
      // Modo preview en navegador
      playUnlockChime();
      showAlert('Modo vista previa. Equipo desbloqueado correctamente.', 'success');
      btnUnlock.disabled = false;
      btnUnlock.innerHTML = '<span>Iniciar Sesión y Desbloquear</span> <span class="arrow-icon">&rarr;</span>';
    }
  });

  // Salir (modo prueba)
  btnExit.addEventListener('click', () => {
    if (window.ciberClient) {
      window.ciberClient.exitApp();
    }
  });

  // Escuchar alertas en tiempo real enviadas por el administrador
  if (window.ciberClient) {
    window.ciberClient.onAlertMessage((data) => {
      playAlertChime();
      const modal = document.getElementById('adminAlertModal');
      const text = document.getElementById('adminAlertText');
      if (modal && text) {
        text.textContent = data.message || 'Atención usuarios de laboratorio.';
        modal.classList.remove('hidden');
      }
    });
  }

  // Cerrar modal de alerta
  const btnCloseAlert = document.getElementById('btnCloseAlertModal');
  if (btnCloseAlert) {
    btnCloseAlert.addEventListener('click', () => {
      document.getElementById('adminAlertModal').classList.add('hidden');
    });
  }
}

// Desbloqueo técnico de emergencia para administradores (Ctrl + Alt + A)
function setupAdminBypass() {
  const modal = document.getElementById('adminBypassModal');
  const btnOpen = document.getElementById('btnAdminBypass');
  const btnCancel = document.getElementById('btnCancelAdminBypass');
  const btnSubmit = document.getElementById('btnSubmitAdminBypass');
  const pwdInput = document.getElementById('adminPasswordInput');
  const feedback = document.getElementById('adminBypassFeedback');

  function openBypass() {
    pwdInput.value = '';
    feedback.className = 'status-alert hidden';
    modal.classList.remove('hidden');
    setTimeout(() => pwdInput.focus(), 100);
  }

  function closeBypass() {
    modal.classList.add('hidden');
  }

  btnOpen.addEventListener('click', openBypass);
  btnCancel.addEventListener('click', closeBypass);

  // Atajo de teclado global en la pantalla: Ctrl + Alt + A
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'a') {
      openBypass();
    }
  });

  async function handleBypassSubmit() {
    const pwd = pwdInput.value;
    if (!pwd) return;

    if (window.ciberClient) {
      const res = await window.ciberClient.techBypass(pwd);
      if (res && res.success) {
        playUnlockChime();
        feedback.className = 'status-alert success';
        feedback.textContent = 'Acceso concedido. Desbloqueando modo mantenimiento...';
        feedback.classList.remove('hidden');
        setTimeout(() => closeBypass(), 800);
      } else {
        playErrorBuzzer();
        feedback.className = 'status-alert error';
        feedback.textContent = res ? res.message : 'Contraseña incorrecta.';
        feedback.classList.remove('hidden');
        pwdInput.focus();
        pwdInput.select();
      }
    } else {
      if (pwd === 'admin123') {
        playUnlockChime();
        feedback.className = 'status-alert success';
        feedback.textContent = 'Acceso concedido (Vista Previa).';
        feedback.classList.remove('hidden');
        setTimeout(closeBypass, 800);
      } else {
        playErrorBuzzer();
        feedback.className = 'status-alert error';
        feedback.textContent = 'Contraseña incorrecta.';
        feedback.classList.remove('hidden');
      }
    }
  }

  btnSubmit.addEventListener('click', handleBypassSubmit);
  pwdInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleBypassSubmit();
  });
}

function showAlert(message, type) {
  const alertBox = document.getElementById('statusAlert');
  alertBox.className = `status-alert ${type}`;
  alertBox.textContent = message;
  alertBox.classList.remove('hidden');

  if (type === 'error') {
    alertBox.style.animation = 'none';
    alertBox.offsetHeight;
    alertBox.style.animation = 'shake 0.3s ease';
  }
}
