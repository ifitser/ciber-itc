const { EventEmitter } = require('events');

// Transporte del cliente nativo: el servidor solo necesita PHP y una base de datos.
class PhpTransport extends EventEmitter {
  constructor(url, options = {}) {
    super();
    this.url = url.replace(/\/$/, ''); this.fetch = options.fetch || globalThis.fetch;
    this.connected = false; this.token = null; this.device = null; this.stopped = false;
    this.handshakePromise = null; this.received = new Set(); this.interval = options.pollInterval || 1000;
    this.timer = setTimeout(() => this.tick(), 0);
  }
  async request(path, body) {
    const response = await this.fetch(this.url + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
    const result = await response.json();
    if (!response.ok || !result.success) { const error = new Error(result.message || 'Error de comunicación con PHP'); error.status = response.status; throw error; }
    return result;
  }
  emit(event, data) {
    if (event === 'client:handshake') {
      this.device = data;
      this.handshakePromise = this.request('/api/client/handshake', data).then(result => {
        this.token = result.connection_token; this.received.clear(); super.emit('client:init_state', result);
      });
      return true;
    }
    if (event === 'client:heartbeat') return true; // Cada consulta actualiza la presencia.
    return super.emit(event, data);
  }
  async tick() {
    if (this.stopped) return;
    try {
      if (!this.token) {
        const response = await this.fetch(this.url + '/api/health', { signal: AbortSignal.timeout(5000) });
        const health = await response.json();
        if (!response.ok || !String(health.runtime).startsWith('PHP')) throw new Error('Se requiere el servidor PHP actualizado.');
        this.connected = true;
        super.emit('connect'); // main.js aporta los datos del hardware en el handshake.
        if (!this.handshakePromise) throw new Error('Faltan datos del equipo.');
        await this.handshakePromise;
      }
      const credentials = { mac_address: this.device.mac_address, connection_token: this.token };
      const result = await this.request('/api/client/poll', credentials);
      const ack = [];
      for (const command of result.commands) {
        if (!this.received.has(command.id)) { super.emit(command.event, command.data); this.received.add(command.id); }
        ack.push(command.id);
      }
      if (ack.length) await this.request('/api/client/ack', { ...credentials, ids: ack });
      if (this.received.size > 5000) this.received = new Set([...this.received].slice(-1000));
    } catch (error) {
      if (this.connected) super.emit('disconnect');
      this.connected = false; this.token = null; this.handshakePromise = null;
      super.emit('connect_error', error);
      if ([401, 403].includes(error.status)) { this.stopped = true; super.emit('client:error', { message: error.message }); }
    } finally { if (!this.stopped) this.timer = setTimeout(() => this.tick(), this.connected ? this.interval : 2500); }
  }
  async disconnect() {
    if (this.stopped) return;
    this.stopped = true; clearTimeout(this.timer);
    const token = this.token; this.token = null; this.connected = false;
    super.emit('disconnect');
    if (token && this.device) {
      try { await this.request('/api/client/disconnect', { mac_address: this.device.mac_address, connection_token: token }); } catch {}
    }
  }
}
module.exports = (url, options) => new PhpTransport(url, options);
module.exports.PhpTransport = PhpTransport;
