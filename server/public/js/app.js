/**
 * CIBER 2.0 - Aplicación Web de Control, Auditoría y Asistencia
 */

// Estado global de la aplicación
const state = {
  activeTab: 'tab-computers',
  selectedLabFilter: 'all',
  selectedPcStatus: 'all',
  selectedScheduleLab: 1,
  computers: [],
  laboratories: [],
  schedules: [],
  attendanceToday: [],
  students: [],
  teachers: [],
  subjects: [],
  auditSessions: [],
  socket: null,
  activeTimers: {},
  attendanceFilterDate: new Date().toISOString().split('T')[0],
  attendanceFilterLab: 'all',
  pcSearchQuery: ''  // Fase 4: búsqueda en cuadrícula de PCs
};

// Inicialización cuando carga el DOM
document.addEventListener('DOMContentLoaded', () => {
  initLucideIcons();
  initClock();
  initSocket();
  initNavigation();
  initModals();
  initFilters();
  initActions();

  // Carga inicial de datos
  loadInitialData();
});

function initLucideIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

// 1. Reloj en vivo
function initClock() {
  const clockEl = document.getElementById('liveClock');
  function update() {
    const now = new Date();
    clockEl.textContent = now.toLocaleTimeString('es-MX', { hour12: false });
  }
  update();
  setInterval(update, 1000);
}

// 2. Conexión WebSocket en tiempo real
function initSocket() {
  const statusBadge = document.getElementById('serverStatusBadge');
  const statusText = document.getElementById('serverStatusText');

  state.socket = io({ reconnectionDelayMax: 5000 });

  state.socket.on('connect', () => {
    statusBadge.className = 'status-indicator live';
    statusText.textContent = 'En Línea (WebSockets)';
    showToast('Conectado al servidor central de control.', 'success');

    // Suscribirse al canal de administradores
    state.socket.emit('admin:subscribe');
    loadInitialData();
  });

  state.socket.on('disconnect', () => {
    statusBadge.className = 'status-indicator';
    statusText.textContent = 'Reconectando...';
  });

  // Evento: Cambio de estado de una PC (bloqueada, en uso por alumno, etc.)
  state.socket.on('pc:status_change', (data) => {
    loadComputers();
    loadAuditSessions();
  });

  // Evento: Conexión o desconexión de clientes PC
  state.socket.on('pc:connected', (data) => {
    showToast(`Equipo [${data.nombre_equipo || data.mac_address}] conectado en Lab ${data.laboratorio_id}.`, 'info');
    loadComputers();
  });

  state.socket.on('pc:disconnected', (data) => {
    loadComputers();
  });

  // Evento: Asistencia actualizada en tiempo real (por otro admin o desde la web)
  state.socket.on('attendance:updated', (data) => {
    showToast(`Asistencia de profesor actualizada: ${data.estado}`, 'info');
    loadTodayAttendance();
  });

  // Evento: Horario agregado o eliminado
  state.socket.on('schedule:updated', () => {
    loadSchedules();
    loadTodayAttendance();
  });
}

// 3. Navegación por pestañas
function initNavigation() {
  const navTabs = document.querySelectorAll('.nav-tab');
  navTabs.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.getAttribute('data-tab');
      navTabs.forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));

      btn.classList.add('active');
      const pane = document.getElementById(targetTab);
      if (pane) pane.classList.add('active');
      state.activeTab = targetTab;
      initLucideIcons();

      // Recarga bajo demanda
      if (targetTab === 'tab-computers') loadComputers();
      if (targetTab === 'tab-schedules') loadSchedules();
      if (targetTab === 'tab-attendance') loadTodayAttendance();
      if (targetTab === 'tab-audit') { loadAuditSessions(); loadAuditKpis(); }
      if (targetTab === 'tab-directory') loadDirectory();
    });
  });
}

// 4. Modales de la aplicación
function initModals() {
  // Botones de cierre
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.getAttribute('data-close');
      closeModal(modalId);
    });
  });

  // Cerrar al dar clic en el backdrop
  document.querySelectorAll('.modal-backdrop').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(modal.id);
    });
  });
}

function openModal(modalId) {
  const m = document.getElementById(modalId);
  if (m) m.classList.add('open');
}

function closeModal(modalId) {
  const m = document.getElementById(modalId);
  if (m) m.classList.remove('open');
}

// 5. Filtros y eventos de interfaz
function initFilters() {
  // Filtros de laboratorio en equipos
  const labPills = document.querySelectorAll('#labPillFilters .pill-btn');
  labPills.forEach(pill => {
    pill.addEventListener('click', () => {
      labPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      state.selectedLabFilter = pill.getAttribute('data-lab');
      renderComputersGrid();
    });
  });

  // --- Fase 4: Búsqueda en vivo en la cuadrícula de PCs ---
  const pcSearchInput = document.getElementById('pcSearchInput');
  if (pcSearchInput) {
    pcSearchInput.addEventListener('input', () => {
      state.pcSearchQuery = pcSearchInput.value.trim().toLowerCase();
      renderComputersGrid();
    });
  }

  // Filtros de sub-pestañas de Horarios (Lab 1 a 6)
  const schedTabs = document.querySelectorAll('#scheduleLabTabs .tab-btn');
  schedTabs.forEach(t => {
    t.addEventListener('click', () => {
      schedTabs.forEach(tb => tb.classList.remove('active'));
      t.classList.add('active');
      state.selectedScheduleLab = parseInt(t.getAttribute('data-scheduletab'), 10);
      renderScheduleMatrix();
    });
  });

  // Buscador y filtros de auditoría (Fase 4: nueva barra con rango de fechas)
  const searchInput = document.getElementById('auditSearchControl');
  const labSelect = document.getElementById('auditFilterLab');
  const dateStartInput = document.getElementById('auditFilterDateStart');
  const dateEndInput = document.getElementById('auditFilterDateEnd');
  const estadoSelect = document.getElementById('auditFilterEstado');
  const btnReset = document.getElementById('btnResetAuditFilters');

  if (searchInput) searchInput.addEventListener('input', () => loadAuditSessions());
  if (labSelect) labSelect.addEventListener('change', () => loadAuditSessions());
  if (dateStartInput) dateStartInput.addEventListener('change', () => loadAuditSessions());
  if (dateEndInput) dateEndInput.addEventListener('change', () => loadAuditSessions());
  if (estadoSelect) estadoSelect.addEventListener('change', () => loadAuditSessions());
  if (btnReset) {
    btnReset.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      if (labSelect) labSelect.value = '';
      if (dateStartInput) dateStartInput.value = '';
      if (dateEndInput) dateEndInput.value = '';
      if (estadoSelect) estadoSelect.value = '';
      loadAuditSessions();
    });
  }
}

// 6. Acciones y botones de formulario
function initActions() {
  // Botón refrescar todo
  document.getElementById('btnRefreshAll').addEventListener('click', () => {
    loadInitialData();
    showToast('Datos sincronizados.', 'info');
  });

  // Botón abrir modal simulación de login por No. Control
  document.getElementById('btnSimulateStudentLogin').addEventListener('click', () => {
    populatePcSelectForLogin();
    document.getElementById('loginControlNumber').value = '';
    const feedback = document.getElementById('loginFeedback');
    feedback.className = 'alert-feedback hidden';
    openModal('modalStudentLogin');
  });

  // Submit de login de alumno
  document.getElementById('btnSubmitStudentLogin').addEventListener('click', handleStudentLoginSubmit);
  document.getElementById('loginControlNumber').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleStudentLoginSubmit();
  });

  // Botón abrir modal asignar horario
  document.getElementById('btnOpenAddScheduleModal').addEventListener('click', () => {
    populateScheduleModalMeta();
    openModal('modalAddSchedule');
  });

  // Guardar nuevo horario
  document.getElementById('btnSaveSchedule').addEventListener('click', handleSaveSchedule);

  // Guardar nueva PC por MAC
  document.getElementById('btnRegisterNewPc').addEventListener('click', () => openModal('modalRegisterPc'));
  document.getElementById('btnSaveNewPc').addEventListener('click', handleSaveNewPc);

  // Exportar auditoría a CSV (sesiones)
  document.getElementById('btnExportCsv').addEventListener('click', () => {
    const dateStart = document.getElementById('auditFilterDateStart')?.value || '';
    const dateEnd = document.getElementById('auditFilterDateEnd')?.value || '';
    const labId = document.getElementById('auditFilterLab')?.value || '';
    let url = '/api/auditoria/export/csv?';
    if (dateStart) url += `fecha_inicio=${dateStart}&`;
    if (dateEnd) url += `fecha_fin=${dateEnd}&`;
    if (labId) url += `laboratorio_id=${labId}&`;
    window.location.href = url;
  });

  // Fase 4: Exportar asistencia docente a CSV
  const btnExportAtt = document.getElementById('btnExportAttendanceCsv');
  if (btnExportAtt) {
    btnExportAtt.addEventListener('click', () => {
      const dateStart = document.getElementById('auditFilterDateStart')?.value || '';
      const dateEnd = document.getElementById('auditFilterDateEnd')?.value || '';
      let url = '/api/auditoria/export/attendance/csv?';
      if (dateStart) url += `fecha_inicio=${dateStart}&`;
      if (dateEnd) url += `fecha_fin=${dateEnd}&`;
      window.location.href = url;
    });
  }

  // Botón enviar mensaje a PC (individual)
  document.getElementById('btnSendRealMessage').addEventListener('click', handleSendMessageSubmit);

  // --- Fase 4: Bloqueo masivo de laboratorio ---
  const btnBatchLock = document.getElementById('btnBatchLockLab');
  if (btnBatchLock) {
    btnBatchLock.addEventListener('click', handleBatchLock);
  }

  // --- Fase 4: Mensaje masivo a laboratorio ---
  const btnBatchMsg = document.getElementById('btnBatchMessageLab');
  if (btnBatchMsg) {
    btnBatchMsg.addEventListener('click', () => {
      // Pre-seleccionar el laboratorio del filtro activo
      const labSel = document.getElementById('batchMsgLab');
      if (labSel && state.selectedLabFilter !== 'all') {
        labSel.value = state.selectedLabFilter;
      } else if (labSel) {
        labSel.value = '';
      }
      document.getElementById('batchMsgContent').value = '';
      openModal('modalBatchMessage');
    });
  }

  const btnSendBatch = document.getElementById('btnSendBatchMessage');
  if (btnSendBatch) {
    btnSendBatch.addEventListener('click', handleBatchMessage);
  }

  // Botón nuevo alumno y profesor
  document.getElementById('btnOpenNewStudentModal').addEventListener('click', () => openModal('modalNewStudent'));
  document.getElementById('btnSaveStudent').addEventListener('click', handleSaveStudent);

  document.getElementById('btnOpenNewTeacherModal').addEventListener('click', () => openModal('modalNewTeacher'));
  document.getElementById('btnSaveTeacher').addEventListener('click', handleSaveTeacher);

  // Botón nueva materia
  const btnNewSubj = document.getElementById('btnOpenNewSubjectModal');
  if (btnNewSubj) {
    btnNewSubj.addEventListener('click', () => openModal('modalNewSubject'));
  }
  const btnSaveSubj = document.getElementById('btnSaveSubject');
  if (btnSaveSubj) {
    btnSaveSubj.addEventListener('click', handleSaveSubject);
  }

  // Filtros de Asistencia Docente (Fecha y Laboratorio)
  const attDateInput = document.getElementById('attFilterDate');
  if (attDateInput) {
    attDateInput.value = state.attendanceFilterDate;
    attDateInput.addEventListener('change', (e) => {
      state.attendanceFilterDate = e.target.value;
      loadTodayAttendance();
    });
  }

  const attLabSelect = document.getElementById('attFilterLab');
  if (attLabSelect) {
    attLabSelect.addEventListener('change', (e) => {
      state.attendanceFilterLab = e.target.value;
      loadTodayAttendance();
    });
  }

  const btnTodayAtt = document.getElementById('btnTodayAttendance');
  if (btnTodayAtt) {
    btnTodayAtt.addEventListener('click', () => {
      state.attendanceFilterDate = new Date().toISOString().split('T')[0];
      if (attDateInput) attDateInput.value = state.attendanceFilterDate;
      state.attendanceFilterLab = 'all';
      if (attLabSelect) attLabSelect.value = 'all';
      loadTodayAttendance();
    });
  }
}

// =========================================================================
// CARGA DE DATOS DESDE LA API
// =========================================================================
async function loadInitialData() {
  await Promise.all([
    loadLaboratories(),
    loadComputers(),
    loadSchedules(),
    loadTodayAttendance(),
    loadDirectoryMeta()
  ]);
}

async function loadLaboratories() {
  try {
    const res = await fetch('/api/laboratorios');
    const json = await res.json();
    if (json.success) {
      state.laboratories = json.data;
    }
  } catch (err) {
    console.error('Error cargando laboratorios:', err);
  }
}

async function loadComputers() {
  try {
    const res = await fetch('/api/computers');
    const json = await res.json();
    if (json.success) {
      state.computers = json.data;
      updateMetricBadges();
      renderComputersGrid();
    }
  } catch (err) {
    console.error('Error cargando computadoras:', err);
  }
}

function updateMetricBadges() {
  const total = state.computers.length;
  const inUse = state.computers.filter(c => c.estado === 'EN_USO').length;
  const locked = state.computers.filter(c => c.estado === 'BLOQUEADA').length;
  const offline = state.computers.filter(c => c.estado === 'DESCONECTADA').length;

  document.getElementById('badgeTotalPcs').textContent = total;
  document.getElementById('statTotalPcs').textContent = total;
  document.getElementById('statInUsePcs').textContent = inUse;
  document.getElementById('statLockedPcs').textContent = locked;
  document.getElementById('statOfflinePcs').textContent = offline;
}

// Renderizado de las tarjetas de PC
function renderComputersGrid() {
  const container = document.getElementById('computersGridContainer');
  container.innerHTML = '';

  let list = state.computers;
  if (state.selectedPcStatus !== 'all') list = list.filter(c => c.estado === state.selectedPcStatus);
  if (state.selectedLabFilter !== 'all') {
    const labId = parseInt(state.selectedLabFilter, 10);
    list = list.filter(c => c.laboratorio_id === labId);
  }

  // Fase 4: Búsqueda en vivo por nombre de equipo o dirección MAC
  if (state.pcSearchQuery) {
    list = list.filter(c =>
      c.nombre_equipo.toLowerCase().includes(state.pcSearchQuery) ||
      c.mac_address.toLowerCase().includes(state.pcSearchQuery)
    );
  }

  if (list.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 3rem; color: var(--text-muted);">
        <i data-lucide="monitor-off" style="width: 48px; height: 48px; margin-bottom: 0.5rem;"></i>
        <p>No hay computadoras registradas para este filtro.</p>
      </div>
    `;
    initLucideIcons();
    return;
  }

  list.forEach(pc => {
    const card = document.createElement('div');
    const stateClass = pc.estado === 'EN_USO' ? 'state-in-use' : (pc.estado === 'BLOQUEADA' ? 'state-locked' : 'state-offline');
    card.className = `pc-card ${stateClass}`;

    let statusBadge = '';
    if (pc.estado === 'EN_USO') {
      statusBadge = `<span class="pc-status-badge badge-in-use"><i data-lucide="user-check"></i> En Uso</span>`;
    } else if (pc.estado === 'BLOQUEADA') {
      statusBadge = `<span class="pc-status-badge badge-locked"><i data-lucide="lock"></i> Bloqueada</span>`;
    } else {
      statusBadge = `<span class="pc-status-badge badge-offline"><i data-lucide="power-off"></i> Desconectada</span>`;
    }

    let sessionHtml = '';
    if (pc.estado === 'EN_USO' && pc.sesion_activa) {
      sessionHtml = `
        <div class="pc-session-box">
          <div class="session-student">${escapeHtml(pc.sesion_activa.alumno_nombre)}</div>
          <div class="session-control">No. Control: <strong>${escapeHtml(pc.sesion_activa.numero_control)}</strong> (${escapeHtml(pc.sesion_activa.carrera || 'Sistemas')})</div>
          <div class="session-timer">
            <i data-lucide="clock"></i>
            <span>Tiempo activo: <strong>${pc.sesion_activa.minutos_transcurridos || 0} min</strong></span>
          </div>
        </div>
      `;
    } else {
      sessionHtml = `
        <div class="pc-session-box" style="background: transparent; border: 1px dashed var(--border-color);">
          <span style="font-size: 0.8rem; color: var(--text-dim);">
            ${pc.estado === 'BLOQUEADA' ? '🔒 Pantalla Kiosk bloqueada (esperando alumno)' : 'Sin conexión activa'}
          </span>
        </div>
      `;
    }

    // Botones de acción según el estado
    let actionButtons = '';
    if (pc.estado === 'EN_USO') {
      actionButtons = `
        <button class="btn btn-warning btn-sm" data-pc-action="lock" title="Cerrar sesión forzosamente y bloquear pantalla">
          <i data-lucide="lock"></i> Bloquear
        </button>
        <button class="btn btn-secondary btn-sm" data-pc-action="message" title="Enviar alerta a la pantalla">
          <i data-lucide="message-square"></i> Mensaje
        </button>
      `;
    } else {
      actionButtons = `
        <button class="btn btn-success btn-sm" data-pc-action="unlock" title="Desbloquear acceso remoto">
          <i data-lucide="unlock"></i> Desbloquear
        </button>
        <button class="btn btn-secondary btn-sm" data-pc-action="message">
          <i data-lucide="message-square"></i> Mensaje
        </button>
      `;
    }

    card.innerHTML = `
      <div class="pc-header">
        <div class="pc-name-group">
          <h4>${escapeHtml(pc.nombre_equipo)}</h4>
          <span class="pc-lab-tag">${escapeHtml(pc.laboratorio_nombre)}</span>
        </div>
        ${statusBadge}
      </div>

      <div class="pc-meta">
        <div class="mac-pill" title="Dirección MAC física de la tarjeta de red">
          <i data-lucide="cpu"></i> MAC: ${escapeHtml(pc.mac_address)}
        </div>
        <span style="font-size: 0.76rem; color: var(--text-dim);">IP: ${escapeHtml(pc.ip_local || '127.0.0.1')} &middot; ${escapeHtml(pc.sistema_operativo || 'Windows')}</span>
      </div>

      ${sessionHtml}

      <div class="pc-actions">
        ${actionButtons}
      </div>
    `;

    if (pc.estado === 'DESCONECTADA') card.querySelectorAll('[data-pc-action]').forEach(button => { button.disabled = true; button.title = 'El cliente está desconectado'; });
    card.querySelector('[data-pc-action="lock"]')?.addEventListener('click', () => handleLockPc(pc.mac_address));
    card.querySelector('[data-pc-action="unlock"]')?.addEventListener('click', () => handleUnlockPc(pc.mac_address));
    card.querySelector('[data-pc-action="message"]')?.addEventListener('click', () => openSendMessageModal(pc.mac_address, pc.nombre_equipo));
    const editButton = document.createElement('button');
    editButton.className = 'btn btn-outline btn-sm'; editButton.textContent = 'Editar equipo';
    editButton.addEventListener('click', () => handleEditRecord('computadoras', pc.id));
    card.querySelector('.pc-actions').appendChild(editButton);
    const deleteButton = document.createElement('button');
    deleteButton.className = 'btn btn-outline btn-sm'; deleteButton.textContent = 'Eliminar equipo';
    deleteButton.style.color = 'var(--danger)';
    deleteButton.addEventListener('click', async () => {
      if (!confirm(`¿Eliminar ${pc.nombre_equipo} (${pc.mac_address}) del inventario?\n\nEl historial se conservará. El cliente debe estar cerrado y no debe tener una sesión abierta.`)) return;
      deleteButton.disabled = true;
      try {
        const response = await fetch(`/api/computers/${encodeURIComponent(pc.mac_address)}`, { method: 'DELETE' });
        const result = await response.json();
        if (!result.success) throw Error(result.message);
        showToast(result.message, 'success');
        await Promise.all([loadComputers(), loadLaboratories()]);
      } catch (error) { showToast(error.message || 'No se pudo eliminar el equipo.', 'error'); deleteButton.disabled = false; }
    });
    card.querySelector('.pc-actions').appendChild(deleteButton);
    container.appendChild(card);
  });

  initLucideIcons();
}

// 7. Acciones remotas de Bloqueo / Desbloqueo por MAC
window.handleLockPc = async function(mac) {
  try {
    const res = await fetch(`/api/computers/${mac}/lock`, { method: 'POST' });
    const json = await res.json();
    if (json.success) {
      showToast(`Equipo [${mac}] bloqueado exitosamente.`, 'info');
      loadComputers();
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error al bloquear equipo', 'error');
  }
};

window.handleUnlockPc = async function(mac) {
  try {
    const res = await fetch(`/api/computers/${mac}/unlock`, { method: 'POST' });
    const json = await res.json();
    if (json.success) {
      showToast(`Equipo [${mac}] desbloqueado exitosamente.`, 'success');
      loadComputers();
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error al desbloquear equipo', 'error');
  }
};

window.openSendMessageModal = function(mac, pcName) {
  document.getElementById('msgTargetMac').value = mac;
  document.getElementById('msgTargetPcLabel').textContent = `Destino: ${pcName} [MAC: ${mac}]`;
  document.getElementById('msgContent').value = '';
  openModal('modalSendMessage');
};

async function handleSendMessageSubmit() {
  const mac = document.getElementById('msgTargetMac').value;
  const message = document.getElementById('msgContent').value.trim();

  if (!message) {
    showToast('Escribe un mensaje para enviar.', 'error');
    return;
  }

  try {
    const res = await fetch(`/api/computers/${mac}/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message })
    });
    const json = await res.json();
    if (json.success) {
      showToast('Mensaje enviado a la pantalla del alumno.', 'success');
      closeModal('modalSendMessage');
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error enviando mensaje.', 'error');
  }
}

// 8. Simular inicio de sesión de alumno por No. Control
function populatePcSelectForLogin() {
  const sel = document.getElementById('loginTargetMac');
  sel.innerHTML = '';
  state.computers.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.mac_address;
    opt.textContent = `${c.nombre_equipo} [${c.laboratorio_nombre}] - MAC: ${c.mac_address}`;
    sel.appendChild(opt);
  });
}

async function handleStudentLoginSubmit() {
  const mac = document.getElementById('loginTargetMac').value;
  const noControl = document.getElementById('loginControlNumber').value.trim();
  const feedback = document.getElementById('loginFeedback');

  if (!noControl) {
    feedback.className = 'alert-feedback error';
    feedback.textContent = 'Ingresa un número de control.';
    feedback.classList.remove('hidden');
    return;
  }

  try {
    const res = await fetch('/api/sessions/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mac_address: mac, numero_control: noControl })
    });
    const json = await res.json();

    if (json.success) {
      feedback.className = 'alert-feedback success';
      feedback.textContent = `¡Bienvenido ${json.student.nombre}! Equipo desbloqueado.`;
      feedback.classList.remove('hidden');
      showToast(`Sesión iniciada para ${json.student.nombre}`, 'success');
      setTimeout(() => {
        closeModal('modalStudentLogin');
        loadComputers();
      }, 1000);
    } else {
      feedback.className = 'alert-feedback error';
      feedback.textContent = json.message;
      feedback.classList.remove('hidden');
    }
  } catch (err) {
    feedback.className = 'alert-feedback error';
    feedback.textContent = 'Error de conexión con el servidor.';
    feedback.classList.remove('hidden');
  }
}

// 9. Horarios para los 6 Laboratorios (08:00 a 22:00)
async function loadSchedules() {
  try {
    const res = await fetch('/api/horarios');
    const json = await res.json();
    if (json.success) {
      state.schedules = json.data;
      renderScheduleMatrix();
    }
  } catch (err) {
    console.error('Error cargando horarios:', err);
  }
}

function renderScheduleMatrix() {
  const container = document.getElementById('scheduleMatrix');
  const labId = state.selectedScheduleLab;

  // Franjas horarias de 08:00 a 22:00 (bloques de 2 horas como estándar escolar)
  const timeSlots = [
    { start: '08:00:00', end: '10:00:00', label: '08:00 - 10:00' },
    { start: '10:00:00', end: '12:00:00', label: '10:00 - 12:00' },
    { start: '12:00:00', end: '14:00:00', label: '12:00 - 14:00' },
    { start: '14:00:00', end: '16:00:00', label: '14:00 - 16:00' },
    { start: '16:00:00', end: '18:00:00', label: '16:00 - 18:00' },
    { start: '18:00:00', end: '20:00:00', label: '18:00 - 20:00' },
    { start: '20:00:00', end: '22:00:00', label: '20:00 - 22:00' }
  ];

  const days = [
    { id: 1, name: 'Lunes' },
    { id: 2, name: 'Martes' },
    { id: 3, name: 'Miércoles' },
    { id: 4, name: 'Jueves' },
    { id: 5, name: 'Viernes' },
    { id: 6, name: 'Sábado' }
  ];

  let html = `
    <table class="matrix-table">
      <thead>
        <tr>
          <th style="width: 110px;">Horario</th>
          ${days.map(d => `<th>${d.name}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
  `;

  timeSlots.forEach(slot => {
    html += `<tr>`;
    html += `<td class="matrix-time-col">${slot.label}</td>`;

    days.forEach(day => {
      // Buscar horario programado en este laboratorio, día y franja
      const matches = state.schedules.filter(h =>
        h.laboratorio_id === labId && 
        h.dia_semana === day.id && 
        h.hora_inicio < slot.end &&
        h.hora_fin > slot.start
      );

      if (matches.length) {
        html += `<td>` + matches.map(match => `

            <div class="schedule-cell-card">
              <button class="schedule-delete-btn" onclick="handleDeleteSchedule(${match.id})" title="Eliminar horario">&times;</button>
              <button type="button" class="btn btn-outline btn-sm schedule-edit" onclick="handleEditRecord('horarios', ${match.id})">Editar</button>
              <button type="button" class="btn btn-primary btn-sm schedule-attendance" onclick="openScheduleAttendance(${match.id})">Tomar asistencia</button>
              <span class="schedule-cell-subject">${escapeHtml(match.materia_nombre)}</span>
              <span class="schedule-cell-teacher">${escapeHtml(match.profesor_nombre)}</span>
              <span class="schedule-cell-group">${match.hora_inicio.slice(0,5)}–${match.hora_fin.slice(0,5)}</span>
              <span class="schedule-cell-group">Grupo: ${escapeHtml(match.grupo || 'A')}</span>
            </div>

        `).join('') + `</td>`;
      } else {
        html += `
          <td>
            <div class="schedule-cell-empty" onclick="quickAssignSchedule(${labId}, ${day.id}, '${slot.start}', '${slot.end}')" title="Asignar materia el ${day.name} (${slot.label})">
              <span>Libre</span>
              <span class="assign-hint">+ Asignar</span>
            </div>
          </td>
        `;
      }
    });

    html += `</tr>`;
  });

  html += `</tbody></table>`;
  container.innerHTML = html;
}

window.quickAssignSchedule = function(labId, dayId, start, end) {
  populateScheduleModalMeta();
  const labSel = document.getElementById('schedLab');
  const daySel = document.getElementById('schedDay');
  const startSel = document.getElementById('schedStart');
  const endSel = document.getElementById('schedEnd');

  if (labSel) labSel.value = labId;
  if (daySel) daySel.value = dayId;
  if (startSel) startSel.value = start;
  if (endSel) endSel.value = end;

  openModal('modalAddSchedule');
};

window.handleDeleteSchedule = async function(id) {
  if (!confirm('¿Eliminar este horario programado?')) return;
  try {
    const res = await fetch(`/api/horarios/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.success) {
      showToast('Horario eliminado.', 'info');
      loadSchedules();
    }
  } catch (err) {
    showToast('Error al eliminar horario', 'error');
  }
};

async function populateScheduleModalMeta() {
  const subjSelect = document.getElementById('schedSubject');
  const profSelect = document.getElementById('schedTeacher');

  subjSelect.innerHTML = '';
  profSelect.innerHTML = '';

  state.subjects.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = `${s.clave} - ${s.nombre}`;
    subjSelect.appendChild(opt);
  });

  state.teachers.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.nombre} (${p.clave_empleado})`;
    profSelect.appendChild(opt);
  });
}

async function handleSaveSchedule() {
  const labId = document.getElementById('schedLab').value;
  const day = document.getElementById('schedDay').value;
  const start = document.getElementById('schedStart').value;
  const end = document.getElementById('schedEnd').value;
  const subjectId = document.getElementById('schedSubject').value;
  const teacherId = document.getElementById('schedTeacher').value;
  const group = document.getElementById('schedGroup').value.trim();

  if (start >= end) {
    showToast('La hora de inicio debe ser anterior a la hora de fin.', 'error');
    return;
  }

  try {
    const res = await fetch('/api/horarios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        laboratorio_id: labId,
        profesor_id: teacherId,
        materia_id: subjectId,
        dia_semana: day,
        hora_inicio: start,
        hora_fin: end,
        grupo: group
      })
    });
    const json = await res.json();
    if (json.success) {
      showToast('Horario programado exitosamente.', 'success');
      closeModal('modalAddSchedule');
      loadSchedules();
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error al guardar horario.', 'error');
  }
}

// 10. Pase de Lista y Asistencia de Profesores
async function loadTodayAttendance() {
  try {
    const url = `/api/asistencias/today?fecha=${encodeURIComponent(state.attendanceFilterDate)}&laboratorio_id=${encodeURIComponent(state.attendanceFilterLab)}`;
    const res = await fetch(url);
    const json = await res.json();
    if (json.success) {
      state.attendanceToday = json.data;
      document.getElementById('badgeTodayClasses').textContent = `${json.data.length} clases`;

      // Actualizar tarjetas de métricas en tiempo real
      if (json.stats) {
        const elTotal = document.getElementById('attStatTotal');
        const elPres = document.getElementById('attStatPresentes');
        const elRet = document.getElementById('attStatRetardos');
        const elFal = document.getElementById('attStatFaltas');
        const elEnC = document.getElementById('attStatEnCurso');
        const elPend = document.getElementById('attStatPendientes');

        if (elTotal) elTotal.textContent = json.stats.total;
        if (elPres) elPres.textContent = json.stats.presentes;
        if (elRet) elRet.textContent = json.stats.retardos;
        if (elFal) elFal.textContent = json.stats.faltas;
        if (elEnC) elEnC.textContent = json.stats.en_curso;
        if (elPend) elPend.textContent = json.stats.pendientes;
      }

      // Subtítulo con formato de fecha
      const [y, m, d] = state.attendanceFilterDate.split('-');
      const viewDate = new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10));
      const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
      const dateString = viewDate.toLocaleDateString('es-MX', options);
      const isToday = state.attendanceFilterDate === new Date().toISOString().split('T')[0];
      document.getElementById('attendanceDateSubtitle').textContent = `${isToday ? 'Clases de hoy' : 'Programación'}: ${dateString}`;

      renderTodayAttendanceList();
    }
  } catch (err) {
    console.error('Error cargando asistencia:', err);
  }
}

function renderTodayAttendanceList() {
  const container = document.getElementById('todayAttendanceList');
  container.innerHTML = '';

  if (state.attendanceToday.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 3rem; background: var(--bg-card); border-radius: var(--radius-md); color: var(--text-muted);">
        <i data-lucide="coffee" style="width: 44px; height: 44px; margin-bottom: 0.5rem;"></i>
        <p>No hay clases de laboratorio programadas para el criterio seleccionado.</p>
      </div>
    `;
    initLucideIcons();
    return;
  }

  state.attendanceToday.forEach(item => {
    const card = document.createElement('div');
    card.className = `attendance-card ${item.en_curso ? 'en-curso' : ''}`;

    const currentStatus = item.asistencia.estado || 'PENDIENTE';

    card.innerHTML = `
      <div class="att-info">
        <div class="att-time-tag">
          <i data-lucide="clock"></i>
          <span>${item.hora_inicio.slice(0, 5)} - ${item.hora_fin.slice(0, 5)} hrs &middot; ${escapeHtml(item.laboratorio_nombre)}</span>
          ${item.en_curso ? '<span class="badge badge-accent">EN CURSO</span>' : ''}
        </div>
        <div class="att-teacher-name">${escapeHtml(item.profesor_nombre)}</div>
        <div class="att-subject-name">Materia: <strong>${escapeHtml(item.materia_nombre)}</strong> (Grupo ${escapeHtml(item.grupo)}) &middot; <span style="color: var(--text-dim); font-size: 0.8rem;">Clave: ${escapeHtml(item.materia_clave || '')}</span></div>
        <div style="font-size: 0.75rem; color: var(--text-dim); margin-top: 0.2rem;">
          ${item.asistencia.hora_registro ? `Registrado a las: <strong>${item.asistencia.hora_registro}</strong> [${item.asistencia.origen_registro}]` : '⚪ Aún sin registrar'}
        </div>
      </div>

      <div class="att-actions-group">
        <input type="text" class="att-obs-input" id="obs_${item.horario_id}" placeholder="Observaciones..." value="${escapeHtml(item.asistencia.observaciones || '')}">
        
        <button class="btn-att ${currentStatus === 'PRESENTE' ? 'active-presente' : ''}" onclick="handleMarkAttendance(${item.horario_id}, ${item.profesor_id}, 'PRESENTE')">
          <i data-lucide="check"></i> Presente
        </button>

        <button class="btn-att ${currentStatus === 'RETARDO' ? 'active-retardo' : ''}" onclick="handleMarkAttendance(${item.horario_id}, ${item.profesor_id}, 'RETARDO')">
          <i data-lucide="alert-triangle"></i> Retardo
        </button>

        <button class="btn-att ${currentStatus === 'FALTA' ? 'active-falta' : ''}" onclick="handleMarkAttendance(${item.horario_id}, ${item.profesor_id}, 'FALTA')">
          <i data-lucide="x-circle"></i> Falta
        </button>

        <button class="btn-att ${currentStatus === 'JUSTIFICADO' ? 'active-justificado' : ''}" onclick="handleMarkAttendance(${item.horario_id}, ${item.profesor_id}, 'JUSTIFICADO')">
          <i data-lucide="file-text"></i> Justificado
        </button>
      </div>
    `;

    container.appendChild(card);
  });

  initLucideIcons();
}

window.handleMarkAttendance = async function(horarioId, profesorId, estado) {
  const obsInput = document.getElementById(`obs_${horarioId}`);
  const observaciones = obsInput ? obsInput.value.trim() : '';

  try {
    const res = await fetch('/api/asistencias/mark', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        horario_id: horarioId,
        profesor_id: profesorId,
        estado: estado,
        observaciones: observaciones,
        origen_registro: 'WEB',
        fecha: state.attendanceFilterDate
      })
    });
    const json = await res.json();
    if (json.success) {
      showToast(`Asistencia guardada: ${estado}`, 'success');
      loadTodayAttendance();
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error al registrar asistencia.', 'error');
  }
};

// 11. Auditoría de Sesiones (Fase 4: rango de fechas + estado)
async function loadAuditSessions() {
  const noControl = document.getElementById('auditSearchControl')?.value.trim() || '';
  const labId = document.getElementById('auditFilterLab')?.value || '';
  const dateStart = document.getElementById('auditFilterDateStart')?.value || '';
  const dateEnd = document.getElementById('auditFilterDateEnd')?.value || '';
  const estado = document.getElementById('auditFilterEstado')?.value || '';

  let url = '/api/auditoria/sessions?';
  if (noControl) url += `numero_control=${encodeURIComponent(noControl)}&`;
  if (labId) url += `laboratorio_id=${labId}&`;
  if (dateStart) url += `fecha_inicio=${dateStart}&`;
  if (dateEnd) url += `fecha_fin=${dateEnd}&`;
  if (estado) url += `estado=${estado}&`;

  try {
    const res = await fetch(url);
    const json = await res.json();
    if (json.success) {
      renderAuditTable(json.data);
    }
  } catch (err) {
    console.error('Error cargando auditoría:', err);
  }
}

// Fase 4: Cargar y mostrar KPIs analíticos de auditoría
async function loadAuditKpis() {
  try {
    const res = await fetch('/api/auditoria/stats');
    const json = await res.json();
    if (json.success && json.stats) {
      const s = json.stats;
      const elTotal = document.getElementById('kpiTotalSesiones');
      const elHoras = document.getElementById('kpiHorasTotales');
      const elAlumnos = document.getElementById('kpiAlumnosUnicos');
      const elProm = document.getElementById('kpiPromedioSesion');

      if (elTotal) elTotal.textContent = s.total_sesiones_historicas || 0;
      if (elHoras) elHoras.textContent = `${s.horas_totales_historicas || 0} h`;
      if (elAlumnos) elAlumnos.textContent = s.alumnos_unicos_atendidos || 0;
      if (elProm) elProm.textContent = `${s.promedio_sesion_minutos || 0} min`;
    }
  } catch (err) {
    console.error('Error cargando KPIs de auditoría:', err);
  }
}

function renderAuditTable(sessions) {
  const tbody = document.getElementById('auditTableBody');
  tbody.innerHTML = '';

  if (sessions.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--text-dim); padding: 2rem;">No se encontraron registros de auditoría.</td></tr>`;
    return;
  }

  sessions.forEach(s => {
    const tr = document.createElement('tr');
    const startStr = new Date(s.hora_inicio).toLocaleString('es-MX');
    const endStr = s.hora_fin ? new Date(s.hora_fin).toLocaleString('es-MX') : '<span class="badge badge-accent">En curso</span>';

    tr.innerHTML = `
      <td><strong>${escapeHtml(s.numero_control)}</strong></td>
      <td>${escapeHtml(s.alumno_nombre)}</td>
      <td>${escapeHtml(s.carrera || 'N/A')}</td>
      <td>${escapeHtml(s.laboratorio_nombre)}</td>
      <td>${escapeHtml(s.nombre_equipo)} <br><span class="mac-pill">${escapeHtml(s.mac_address)}</span></td>
      <td>${startStr}</td>
      <td>${endStr}</td>
      <td><strong>${s.duracion_minutos || 0} min</strong></td>
      <td><span class="badge ${s.en_curso ? 'badge-accent' : ''}">${escapeHtml(s.motivo_fin || 'ACTIVA')}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

// 12. Directorio de Alumnos, Profesores y Materias
async function loadDirectoryMeta() {
  try {
    const [pRes, mRes, aRes] = await Promise.all([
      fetch('/api/horarios/meta/profesores'),
      fetch('/api/horarios/meta/materias'),
      fetch('/api/auth/students')
    ]);
    const pJson = await pRes.json();
    const mJson = await mRes.json();
    const aJson = await aRes.json();

    if (pJson.success) state.teachers = pJson.data;
    if (mJson.success) state.subjects = mJson.data;
    if (aJson.success) state.students = aJson.data;
  } catch (e) {
    console.error('Error cargando meta:', e);
  }
}

function loadDirectory() {
  loadDirectoryMeta().then(() => {
    // Render alumnos
    const alList = document.getElementById('studentsDirectoryList');
    alList.innerHTML = '';
    state.students.forEach(a => {
      const div = document.createElement('div');
      div.className = 'dir-item';
      div.innerHTML = `
        <div>
          <div class="dir-item-name">${escapeHtml(a.nombre)}</div>
          <div class="dir-item-sub">No. Control: <strong style="color: var(--primary);">${escapeHtml(a.numero_control)}</strong> &middot; ${escapeHtml(a.carrera)}</div>
        </div>
        <span class="badge">${a.activo ? 'Activo' : 'Inactivo'}</span>
      `;
      const edit = document.createElement('button'); edit.className = 'btn btn-outline btn-sm'; edit.textContent = 'Editar';
      edit.addEventListener('click', () => handleEditRecord('alumnos', a.numero_control));
      div.appendChild(edit);
      alList.appendChild(div);
    });

    // Render profesores
    const prList = document.getElementById('teachersDirectoryList');
    if (prList) {
      prList.innerHTML = '';
      state.teachers.forEach(p => {
        const div = document.createElement('div');
        div.className = 'dir-item';
        div.innerHTML = `
          <div>
            <div class="dir-item-name">${escapeHtml(p.nombre)}</div>
            <div class="dir-item-sub">Clave: <strong style="color: var(--primary);">${escapeHtml(p.clave_empleado)}</strong> &middot; ${escapeHtml(p.correo || 'Sin correo')}</div>
          </div>
          <button class="btn btn-outline btn-sm" onclick="handleDeleteTeacher(${p.id})" title="Eliminar profesor" style="padding: 0.2rem 0.5rem; font-size: 0.75rem; color: var(--danger); border-color: rgba(239,68,68,0.3);">&times;</button>
        `;
        const edit = document.createElement('button'); edit.className = 'btn btn-outline btn-sm'; edit.textContent = 'Editar';
      edit.addEventListener('click', () => handleEditRecord('profesores', p.id));
      div.appendChild(edit);
      prList.appendChild(div);
      });
    }

    // Render materias
    const subList = document.getElementById('subjectsDirectoryList');
    if (subList) {
      subList.innerHTML = '';
      state.subjects.forEach(m => {
        const div = document.createElement('div');
        div.className = 'dir-item';
        div.innerHTML = `
          <div>
            <div class="dir-item-name">${escapeHtml(m.nombre)}</div>
            <div class="dir-item-sub">Clave: <strong style="color: var(--primary);">${escapeHtml(m.clave)}</strong> &middot; ${m.creditos || 5} créditos SATCA</div>
          </div>
          <button class="btn btn-outline btn-sm" onclick="handleDeleteSubject(${m.id})" title="Eliminar materia" style="padding: 0.2rem 0.5rem; font-size: 0.75rem; color: var(--danger); border-color: rgba(239,68,68,0.3);">&times;</button>
        `;
        const edit = document.createElement('button'); edit.className = 'btn btn-outline btn-sm'; edit.textContent = 'Editar';
      edit.addEventListener('click', () => handleEditRecord('materias', m.id));
      div.appendChild(edit);
      subList.appendChild(div);
      });
    }
  });
}

async function handleSaveStudent() {
  const noControl = document.getElementById('newStudentNoControl').value.trim();
  const name = document.getElementById('newStudentName').value.trim();
  const career = document.getElementById('newStudentCareer').value.trim();

  if (!noControl || !name) {
    showToast('Número de control y nombre son requeridos.', 'error');
    return;
  }

  try {
    const res = await fetch('/api/auth/students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ numero_control: noControl, nombre: name, carrera: career })
    });
    const json = await res.json();
    if (json.success) {
      showToast('Alumno registrado con éxito.', 'success');
      closeModal('modalNewStudent');
      loadDirectory();
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error al registrar alumno.', 'error');
  }
}

async function handleSaveTeacher() {
  const clave = document.getElementById('newTeacherClave').value.trim();
  const name = document.getElementById('newTeacherName').value.trim();
  const email = document.getElementById('newTeacherEmail').value.trim();

  if (!clave || !name) {
    showToast('Clave y nombre del profesor requeridos.', 'error');
    return;
  }

  try {
    const res = await fetch('/api/horarios/meta/profesores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clave_empleado: clave, nombre: name, correo: email })
    });
    const json = await res.json();
    if (json.success) {
      showToast('Profesor registrado.', 'success');
      closeModal('modalNewTeacher');
      loadDirectory();
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error al registrar profesor.', 'error');
  }
}

async function handleSaveSubject() {
  const clave = document.getElementById('newSubjectClave').value.trim();
  const name = document.getElementById('newSubjectName').value.trim();
  const credits = parseInt(document.getElementById('newSubjectCredits').value, 10) || 5;

  if (!clave || !name) {
    showToast('Clave y nombre de la materia requeridos.', 'error');
    return;
  }

  try {
    const res = await fetch('/api/horarios/meta/materias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clave, nombre: name, creditos: credits })
    });
    const json = await res.json();
    if (json.success) {
      showToast('Materia registrada con éxito.', 'success');
      closeModal('modalNewSubject');
      document.getElementById('newSubjectClave').value = '';
      document.getElementById('newSubjectName').value = '';
      loadDirectory();
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error al registrar materia.', 'error');
  }
}

window.handleDeleteSubject = async function(id) {
  if (!confirm('¿Eliminar esta materia del catálogo?')) return;
  try {
    const res = await fetch(`/api/horarios/meta/materias/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.success) {
      showToast('Materia eliminada.', 'info');
      loadDirectory();
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error al eliminar materia.', 'error');
  }
};

window.handleDeleteTeacher = async function(id) {
  if (!confirm('¿Eliminar este profesor de la plantilla docente?')) return;
  try {
    const res = await fetch(`/api/horarios/meta/profesores/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.success) {
      showToast('Profesor eliminado.', 'info');
      loadDirectory();
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error al eliminar profesor.', 'error');
  }
};

async function handleSaveNewPc() {
  const mac = document.getElementById('newPcMac').value.trim();
  const name = document.getElementById('newPcName').value.trim();
  const lab = document.getElementById('newPcLab').value;

  if (!mac) {
    showToast('La dirección MAC es obligatoria.', 'error');
    return;
  }

  try {
    const res = await fetch('/api/computers/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mac_address: mac, nombre_equipo: name, laboratorio_id: lab })
    });
    const json = await res.json();
    if (json.success) {
      showToast('Computadora registrada con éxito.', 'success');
      closeModal('modalRegisterPc');
      loadComputers();
    } else {
      showToast(json.message, 'error');
    }
  } catch (err) {
    showToast('Error al registrar computadora.', 'error');
  }
}

// 13. Toasts y Utilidades
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  let iconName = 'info';
  if (type === 'success') iconName = 'check-circle';
  if (type === 'error') iconName = 'alert-octagon';

  toast.innerHTML = `<i data-lucide="${iconName}"></i> <span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);
  initLucideIcons();

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(50px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// =========================================================================
// FASE 4: ACCIONES MASIVAS POR LABORATORIO
// =========================================================================

// Bloqueo masivo de laboratorio
async function handleBatchLock() {
  const labId = state.selectedLabFilter !== 'all' ? state.selectedLabFilter : null;
  const labLabel = labId ? `Laboratorio ${labId}` : 'TODOS los laboratorios';

  if (!confirm(`¿Bloquear TODAS las computadoras de ${labLabel}? Las sesiones activas se cerrarán automáticamente.`)) return;

  try {
    const body = labId ? { laboratorio_id: parseInt(labId, 10) } : {};
    const res = await fetch('/api/computers/batch/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const json = await res.json();
    if (json.success) {
      showToast(`🔒 ${json.message}`, 'success');
      loadComputers();
    } else {
      showToast(json.message || 'Error al bloquear equipos.', 'error');
    }
  } catch (err) {
    showToast('Error de red al bloquear laboratorio.', 'error');
  }
}

// Mensaje masivo a laboratorio
async function handleBatchMessage() {
  const labId = document.getElementById('batchMsgLab')?.value || null;
  const message = document.getElementById('batchMsgContent')?.value.trim() || '';

  if (!message) {
    showToast('Escribe un mensaje antes de enviar.', 'error');
    return;
  }

  try {
    const body = { message };
    if (labId) body.laboratorio_id = parseInt(labId, 10);

    const res = await fetch('/api/computers/batch/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const json = await res.json();
    if (json.success) {
      showToast(`📢 ${json.message}`, 'success');
      closeModal('modalBatchMessage');
    } else {
      showToast(json.message || 'Error al enviar mensaje masivo.', 'error');
    }
  } catch (err) {
    showToast('Error de red al enviar mensaje masivo.', 'error');
  }
}

// Helper: Presets de mensajes rápidos en el modal de mensaje masivo
window.setBatchPreset = function(text) {
  const ta = document.getElementById('batchMsgContent');
  if (ta) ta.value = text;
};
