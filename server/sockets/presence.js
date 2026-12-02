const activeSocketsByMac = new Map();
let io;
function initPresence(server) { io = server; activeSocketsByMac.clear(); }
function isOnline(mac) {
  const socket = io?.sockets.sockets.get(activeSocketsByMac.get(String(mac).toUpperCase()));
  return Boolean(socket?.connected && socket.data.clientReady);
}
function withPresence(pc) {
  const conectado = isOnline(pc.mac_address);
  return { ...pc, conectado, estado: conectado ? pc.estado : 'DESCONECTADA' };
}
module.exports = { activeSocketsByMac, initPresence, isOnline, withPresence };
