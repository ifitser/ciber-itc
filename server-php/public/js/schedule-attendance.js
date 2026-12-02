let attendanceClass = null;
let attendanceLoad = 0;
const schoolDays = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
function dateForClass(day) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Cancun' }).format(new Date());
  const date = new Date(today + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) + day - 1);
  return date.toISOString().slice(0, 10);
}
async function loadScheduleAttendance() {
  const sequence = ++attendanceLoad;
  const selected = attendanceClass;
  if (!selected) return;
  const date = document.getElementById('scheduleAttendanceDate').value;
  const save = document.getElementById('saveScheduleAttendance');
  const status = document.getElementById('scheduleAttendanceStatus');
  const notes = document.getElementById('scheduleAttendanceNotes');
  const current = document.getElementById('scheduleAttendanceCurrent');
  const error = document.getElementById('scheduleAttendanceError');
  save.disabled = true; status.disabled = true; notes.disabled = true;
  status.value = ''; notes.value = ''; error.textContent = ''; current.textContent = '';
  if (!date || new Date(date + 'T12:00:00Z').getUTCDay() !== selected.dia_semana) {
    error.textContent = 'Selecciona una fecha que sea ' + schoolDays[selected.dia_semana].toLowerCase() + '.'; return;
  }
  current.textContent = 'Consultando asistencia…';
  try {
    const response = await fetch(`/api/asistencias/record?horario_id=${selected.id}&fecha=${encodeURIComponent(date)}`);
    const result = await response.json();
    if (sequence !== attendanceLoad) return;
    if (!result.success) throw Error(result.message);
    if (result.data) {
      status.value = result.data.estado; notes.value = result.data.observaciones || '';
      current.textContent = `Registrada: ${result.data.estado} · ${result.data.hora_registro}. Puedes actualizarla.`;
      if (result.data.profesor_id !== selected.profesor_id) throw Error('El registro existente corresponde a otro docente. Revisa el historial antes de modificarlo.');
    } else current.textContent = 'Sin asistencia registrada para esta fecha.';
    status.disabled = false; notes.disabled = false; save.disabled = false;
  } catch (failure) {
    if (sequence === attendanceLoad) { current.textContent = ''; error.textContent = failure.message || 'No se pudo consultar la asistencia.'; }
  }
}
window.openScheduleAttendance = function(id) {
  const selected = state.schedules.find(item => item.id === id);
  if (!selected) { showToast('Actualiza el calendario: la clase ya no está disponible.', 'error'); return; }
  attendanceClass = selected;
  document.getElementById('scheduleAttendanceDetails').textContent = `${selected.materia_nombre}\n${selected.profesor_nombre}\n${selected.laboratorio_nombre} · ${schoolDays[selected.dia_semana]} · ${selected.hora_inicio.slice(0, 5)}–${selected.hora_fin.slice(0, 5)} · Grupo ${selected.grupo}`;
  document.getElementById('scheduleAttendanceDate').value = dateForClass(selected.dia_semana);
  openModal('modalScheduleAttendance');
  loadScheduleAttendance();
};
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('scheduleAttendanceDate').addEventListener('change', loadScheduleAttendance);
  document.querySelectorAll('[data-close="modalScheduleAttendance"]').forEach(button => button.addEventListener('click', () => { attendanceLoad++; attendanceClass = null; }));
  document.getElementById('scheduleAttendanceForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!attendanceClass) return;
    const save = document.getElementById('saveScheduleAttendance');
    if (save.disabled) return;
    save.disabled = true;
    const body = {
      horario_id: attendanceClass.id, profesor_id: attendanceClass.profesor_id,
      fecha: document.getElementById('scheduleAttendanceDate').value,
      estado: document.getElementById('scheduleAttendanceStatus').value,
      observaciones: document.getElementById('scheduleAttendanceNotes').value.trim(), origen_registro: 'WEB'
    };
    const sequence = attendanceLoad;
    try {
      const response = await fetch('/api/asistencias/mark', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!result.success) throw Error(result.message);
      if (sequence === attendanceLoad) closeModal('modalScheduleAttendance');
      showToast(`Asistencia guardada: ${body.estado} (${body.fecha}).`, 'success');
      loadTodayAttendance();
    } catch (failure) {
      if (sequence === attendanceLoad) { document.getElementById('scheduleAttendanceError').textContent = failure.message; save.disabled = false; }
    }
  });
});
