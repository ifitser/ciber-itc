document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-directory]').forEach(section => {
    const kind = section.dataset.directory;
    const input = section.querySelector('[data-file]');
    const result = section.querySelector('[data-result]');
    section.querySelectorAll('[data-export]').forEach(button => button.addEventListener('click', () => {
      window.location.href = `/api/directory/${kind}/export?format=${button.dataset.export}`;
    }));
    section.querySelector('[data-import]').addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0]; if (!file) return;
      const button = section.querySelector('[data-import]'); button.disabled = true;
      try {
        if (file.size > 5 * 1024 * 1024) throw Error('El archivo supera 5 MB.');
        result.textContent = 'Validando archivo…';
        const send = preview => fetch(`/api/directory/${kind}/import${preview ? '?preview=1' : ''}`, {
          method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name) }, body: file
        }).then(r => r.json());
        const validation = await send(true);
        if (!validation.success) {
          result.textContent = validation.message + '\n' + (validation.errors || []).map(e => `Fila ${e.fila}: ${e.mensaje}`).join('\n');
          return;
        }
        const sample = validation.preview.map(row => `${row.numero_control || row.clave_empleado} — ${row.nombre}`).join('\n');
        if (!confirm(`Se validaron ${validation.total} registros.\n\nPrimeros registros:\n${sample}\n\nSe agregarán los nuevos y se omitirán los existentes, sin reemplazarlos. ¿Importar?`)) {
          result.textContent = 'Importación cancelada.'; return;
        }
        result.textContent = 'Importando…';
        const response = await send(false);
        result.textContent = response.message;
        if (response.success) loadDirectory();
      } catch (error) { result.textContent = 'No se pudo importar: ' + error.message; }
      finally { button.disabled = false; input.value = ''; }
    });
  });
  const fileInput = document.getElementById('wallpaperFile');
  const preview = document.getElementById('wallpaperPreview');
  const save = document.getElementById('saveWallpaper');
  const result = document.getElementById('wallpaperResult');
  let previewUrl;
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0]; save.disabled = true;
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 5 * 1024 * 1024) { result.textContent = 'Selecciona PNG o JPEG de hasta 5 MB.'; fileInput.value = ''; return; }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file); preview.src = previewUrl; save.disabled = false;
    result.textContent = 'Vista previa. Pulsa Guardar fondo para aplicarlo.';
  });
  save.addEventListener('click', async () => {
    const file = fileInput.files[0]; if (!file) return;
    save.disabled = true;
    try {
      const response = await fetch('/api/settings/wallpaper', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
      const data = await response.json();
      if (!data.success) throw Error(data.message);
      preview.src = data.url; fileInput.value = '';
      result.textContent = 'Fondo guardado y enviado a los clientes conectados.';
    } catch (error) { result.textContent = error.message; save.disabled = false; }
  });
  state.socket?.on('directory:updated', () => { if (state.activeTab === 'tab-directory') loadDirectory(); });
  state.socket?.on('settings:wallpaper', data => { if (!fileInput.files.length) preview.src = data.url; });
});
