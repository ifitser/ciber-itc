const editDefinitions = {
  alumnos: { title: 'Editar alumno', source: 'students', fields: [
    ['numero_control', 'Número de control', 'readonly'], ['nombre', 'Nombre completo', 'text', 100], ['carrera', 'Carrera', 'text', 100], ['semestre', 'Semestre', 'number', 20], ['activo', 'Estado', 'active']
  ] },
  profesores: { title: 'Editar maestro', source: 'teachers', fields: [
    ['clave_empleado', 'Clave de empleado', 'text', 20], ['nombre', 'Nombre completo', 'text', 100], ['correo', 'Correo', 'email', 100], ['telefono', 'Teléfono', 'text', 20], ['activo', 'Estado', 'active']
  ] },
  materias: { title: 'Editar materia', source: 'subjects', fields: [
    ['clave', 'Clave de materia', 'text', 20], ['nombre', 'Nombre', 'text', 100], ['creditos', 'Créditos SATCA', 'number', 20]
  ] },
  computadoras: { title: 'Editar equipo', source: 'computers', fields: [
    ['mac_address', 'MAC del equipo', 'readonly'], ['nombre_equipo', 'Nombre / número del equipo (ej. LAB1-PC05)', 'text', 50], ['laboratorio_id', 'Laboratorio', 'laboratories']
  ] },
  horarios: { title: 'Editar horario', source: 'schedules', fields: [
    ['laboratorio_id', 'Laboratorio', 'laboratories'], ['dia_semana', 'Día de la semana', 'days'], ['hora_inicio', 'Hora de inicio', 'time'], ['hora_fin', 'Hora de fin', 'time'], ['materia_id', 'Materia', 'subjects'], ['profesor_id', 'Maestro', 'teachers'], ['grupo', 'Grupo', 'text', 20]
  ] }
};
let editTarget;
window.handleEditRecord = async function(kind, id) {
  const definition = editDefinitions[kind]; if (!definition) return;
  // Refrescar catálogos para ofrecer laboratorios y docentes actuales.
  await Promise.all([loadDirectoryMeta(), loadLaboratories()]);
  const row = state[definition.source].find(r => String(kind === 'alumnos' ? r.numero_control : r.id) === String(id));
  if (!row) { showToast('El registro ya no está disponible. Actualiza la lista.', 'error'); return; }
  editTarget = { kind, id };
  document.getElementById('editRecordTitle').textContent = definition.title;
  const container = document.getElementById('editRecordFields'); container.replaceChildren();
  document.getElementById('editRecordError').textContent = '';
  for (const [key, labelText, type, max] of definition.fields) {
    const group = document.createElement('div'); group.className = 'form-group';
    const label = document.createElement('label'); label.htmlFor = 'edit-' + key; label.textContent = labelText;
    const select = ['active', 'days', 'laboratories', 'subjects', 'teachers'].includes(type);
    const input = document.createElement(select ? 'select' : 'input'); input.id = 'edit-' + key; input.name = key;
    input.className = select ? 'custom-select' : 'custom-input';
    if (select) {
      let options = type === 'active' ? [[1, 'Activo'], [0, 'Inactivo']] : type === 'days' ? ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'].map((d, i) => [i + 1, d]) : state[type].map(r => [r.id, r.nombre]);
      for (const [value, text] of options) { const option = document.createElement('option'); option.value = value; option.textContent = text; input.appendChild(option); }
    } else {
      input.type = type === 'readonly' ? 'text' : type;
      if (type === 'readonly') input.readOnly = true;
      if (type === 'number') { input.min = 1; input.max = max; input.step = 1; }
      else if (max) input.maxLength = max;
      if (type === 'time') { input.min = '08:00'; input.max = '22:00'; input.step = 60; }
    }
    input.value = type === 'time' ? String(row[key]).slice(0, 5) : row[key] ?? (type === 'active' ? 1 : '');
    input.required = !['carrera', 'correo', 'telefono'].includes(key);
    group.append(label, input); container.appendChild(group);
    if (type === 'readonly') { const note = document.createElement('small'); note.className = 'text-muted'; note.textContent = 'Identificador fijo para conservar las relaciones y el historial.'; group.appendChild(note); }
  }
  document.getElementById('saveEditRecord').disabled = false;
  openModal('modalEditRecord');
};
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-pc-status]').forEach(card => {
    const apply = () => {
      state.selectedPcStatus = card.dataset.pcStatus;
      document.querySelectorAll('[data-pc-status]').forEach(other => { const selected = other === card; other.classList.toggle('selected-status', selected); other.setAttribute('aria-pressed', String(selected)); });
      renderComputersGrid();
    };
    card.addEventListener('click', apply);
    card.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); apply(); } });
  });
  document.getElementById('editRecordForm').addEventListener('submit', async event => {
    event.preventDefault(); if (!editTarget) return;
    const target = { ...editTarget };
    const button = document.getElementById('saveEditRecord'); button.disabled = true;
    const error = document.getElementById('editRecordError'); error.textContent = '';
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const response = await fetch(`/api/edit/${target.kind}/${encodeURIComponent(target.id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const result = await response.json();
      if (!result.success) throw Error(result.message);
      closeModal('modalEditRecord'); showToast('Cambios guardados.', 'success');
      loadDirectory(); loadSchedules(); loadTodayAttendance(); loadComputers();
    } catch (failure) { error.textContent = failure.message || 'No se pudieron guardar los cambios.'; }
    finally { button.disabled = false; }
  });
});
