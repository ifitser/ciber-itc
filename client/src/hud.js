let timerInterval = null;
let startTime = Date.now();

// Sintetizador de audio para notificaciones
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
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
      gain.gain.exponentialRampToValueAtTime(0.2, now + i * 0.15 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.15 + 0.4);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.15);
      osc.stop(now + i * 0.15 + 0.42);
    });
  } catch (e) {}
}

document.addEventListener('DOMContentLoaded', () => {
  setupHudListeners();
});

function setupHudListeners() {
  const btnEnd = document.getElementById('btnHudEndSession');

  btnEnd.addEventListener('click', async () => {
    if (window.ciberClient) {
      btnEnd.disabled = true;
      const res = await window.ciberClient.confirmAndEndSession();
      if (res && res.cancelled) {
        btnEnd.disabled = false;
      }
    } else {
      if (confirm('¿Deseas cerrar tu sesión de uso ahora? El equipo se bloqueará.')) {
        alert('Sesión finalizada (Modo Vista Previa)');
      }
    }
  });

  // Escuchar cuando se pasa a estado desbloqueado con datos de sesión
  if (window.ciberClient) {
    window.ciberClient.onLockStateChanged((data) => {
      if (!data.locked && data.session) {
        const student = data.session.student;
        if (student) {
          document.getElementById('hudStudentName').textContent = student.nombre || 'Alumno';
          document.getElementById('hudControlNumber').textContent = `No. Control: ${student.numero_control || '---'}`;
        }
        startTime = data.session.start_time ? new Date(data.session.start_time).getTime() : Date.now();
        startTimer();
      } else {
        stopTimer();
      }
    });

    // Escuchar alertas remotas del administrador
    window.ciberClient.onAlertMessage((data) => {
      playAlertChime();
      alert(`📢 MENSAJE DEL ADMINISTRADOR:\n\n${data.message || 'Atención usuarios de laboratorio.'}`);
    });
  }
}

function startTimer() {
  stopTimer();
  updateTimerDisplay();
  timerInterval = setInterval(updateTimerDisplay, 1000);
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function updateTimerDisplay() {
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - startTime) / 1000));
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;

  const formatted = [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0')
  ].join(':');

  const timerEl = document.getElementById('hudSessionTimer');
  if (timerEl) {
    timerEl.textContent = formatted;
  }
}
