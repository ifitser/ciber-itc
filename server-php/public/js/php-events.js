// Notificaciones del panel por HTTP. No requiere Socket.IO ni servidor Node.js.
window.io = function() {
  const listeners = new Map(); let connected = false; let cursor = null;
  const fire = (name, data) => (listeners.get(name) || []).forEach(handler => handler(data));
  const socket = { on(name, handler) { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name).push(handler); return socket; }, emit() {} };
  async function poll() {
    try {
      const response = await fetch('/api/events' + (cursor === null ? '' : '?after=' + cursor), { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      const result = await response.json(); if (!response.ok || !result.success) throw Error('Servidor no disponible');
      if (!connected) { connected = true; fire('connect'); }
      cursor = result.cursor;
      result.events.forEach(event => fire(event.event, event.data));
    } catch { if (connected) fire('disconnect'); connected = false; }
    setTimeout(poll, connected ? 1000 : 2500);
  }
  setTimeout(poll, 0);
  return socket;
};
