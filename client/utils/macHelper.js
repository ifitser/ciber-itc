const os = require('os');
const { execSync } = require('child_process');

const VIRTUAL_NAME_PATTERNS = [
  'virtual',
  'vmware',
  'vbox',
  'virtualbox',
  'wsl',
  'vethernet',
  'hyper-v',
  'bluetooth',
  'loopback',
  'pseudo',
  'docker',
  'container',
  'npcap',
  'tap',
  'tun',
  'teredo',
  'tailscale',
  'zerotier',
  'wireguard',
  'openvpn'
];

/**
 * Normaliza una dirección MAC al formato estándar 'AA:BB:CC:DD:EE:FF'
 */
function normalizeMac(mac) {
  if (!mac) return null;
  const clean = mac.trim().replace(/[-_.]/g, ':').toUpperCase();
  if (/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(clean)) {
    return clean;
  }
  return null;
}

/**
 * Detecta si el nombre de una interfaz corresponde a un adaptador virtual
 */
function isVirtualInterface(name) {
  if (!name) return false;
  const lower = name.toLowerCase();
  return VIRTUAL_NAME_PATTERNS.some(pat => lower.includes(pat));
}

/**
 * Obtiene la dirección MAC física en sistemas Windows utilizando getmac nativo
 */
function getWindowsPhysicalMac() {
  try {
    const output = execSync('getmac /fo csv /v', { encoding: 'utf8', timeout: 3000 });
    const lines = output.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length <= 1) return null;

    // Header es lines[0], los adaptadores son lines[1..n]
    const entries = [];
    for (let i = 1; i < lines.length; i++) {
      // Formato CSV básico con comillas: "Nombre","Adaptador","Dirección","Transporte"
      const cols = lines[i].split('","').map(col => col.replace(/(^"|"$)/g, '').trim());
      if (cols.length >= 4) {
        const connName = cols[0];
        const adapterDesc = cols[1];
        const rawMac = cols[2];
        const transport = cols[3];

        if (isVirtualInterface(connName) || isVirtualInterface(adapterDesc)) {
          continue;
        }

        const mac = normalizeMac(rawMac);
        if (mac && mac !== '00:00:00:00:00:00' && mac !== 'FF:FF:FF:FF:FF:FF') {
          entries.push({
            name: connName,
            description: adapterDesc,
            mac,
            connected: !transport.toLowerCase().includes('desconectado') && !transport.toLowerCase().includes('disconnected')
          });
        }
      }
    }

    if (entries.length === 0) return null;

    // 1. Priorizar adaptador físico que esté activamente conectado (con transporte TCP/IP)
    const active = entries.find(e => e.connected);
    if (active) return active;

    // 2. Priorizar Ethernet física sobre Wi-Fi si ambas están presentes
    const ethernet = entries.find(e => e.name.toLowerCase().includes('ethernet'));
    if (ethernet) return ethernet;

    // 3. Primer adaptador físico detectado
    return entries[0];
  } catch (err) {
    return null;
  }
}

/**
 * Obtiene la IP local asociada a una interfaz o dirección MAC
 */
function getLocalIp(targetMac, targetName) {
  const interfaces = os.networkInterfaces();

  if (targetName && interfaces[targetName]) {
    const ipv4 = interfaces[targetName].find(net => !net.internal && (net.family === 'IPv4' || net.family === 4));
    if (ipv4) return ipv4.address;
  }

  for (const name of Object.keys(interfaces)) {
    if (isVirtualInterface(name)) continue;
    for (const net of interfaces[name]) {
      if (!net.internal && (net.family === 'IPv4' || net.family === 4)) {
        if (targetMac && normalizeMac(net.mac) === targetMac) {
          return net.address;
        }
      }
    }
  }

  // Fallback a primera IPv4 real no interna
  for (const name of Object.keys(interfaces)) {
    if (isVirtualInterface(name)) continue;
    for (const net of interfaces[name]) {
      if (!net.internal && (net.family === 'IPv4' || net.family === 4)) {
        return net.address;
      }
    }
  }

  return '127.0.0.1';
}

/**
 * Obtiene la dirección MAC física principal de la computadora activa,
 * ignorando adaptadores virtuales (VMware, VirtualBox, WSL, Hyper-V, Loopback).
 * 
 * @param {string} [manualOverride] MAC manual opcional para pruebas
 */
function getPhysicalMacAddress(manualOverride = null) {
  // 1. Comprobar override manual o variable de entorno
  const override = manualOverride || process.env.MAC_OVERRIDE;
  if (override) {
    const norm = normalizeMac(override);
    if (norm) {
      return {
        mac: norm,
        ip: getLocalIp(norm),
        interfaceName: 'Manual-Override'
      };
    }
  }

  // 2. En Windows, intentar con comando nativo getmac (más preciso para descartar vEthernet)
  if (os.platform() === 'win32') {
    const winPhysical = getWindowsPhysicalMac();
    if (winPhysical) {
      return {
        mac: winPhysical.mac,
        ip: getLocalIp(winPhysical.mac, winPhysical.name),
        interfaceName: winPhysical.name,
        adapterDescription: winPhysical.description
      };
    }
  }

  // 3. Análisis exhaustivo mediante os.networkInterfaces() con lista negra estricta
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const name of Object.keys(interfaces)) {
    if (isVirtualInterface(name)) continue;

    const netList = interfaces[name] || [];
    for (const net of netList) {
      if (
        !net.internal &&
        net.mac &&
        net.mac !== '00:00:00:00:00:00' &&
        net.mac.toLowerCase() !== 'ff:ff:ff:ff:ff:ff'
      ) {
        const norm = normalizeMac(net.mac);
        if (norm) {
          candidates.push({
            name,
            mac: norm,
            family: net.family,
            address: net.address
          });
        }
      }
    }
  }

  // Priorizar interfaces Ethernet y Wi-Fi reales con IPv4
  const ipv4Candidate = candidates.find(c => c.family === 'IPv4' || c.family === 4);
  if (ipv4Candidate) {
    return {
      mac: ipv4Candidate.mac,
      ip: ipv4Candidate.address,
      interfaceName: ipv4Candidate.name
    };
  }

  if (candidates.length > 0) {
    return {
      mac: candidates[0].mac,
      ip: candidates[0].address || '127.0.0.1',
      interfaceName: candidates[0].name
    };
  }

  // Fallback si no hay adaptador activo (ej. entorno de pruebas aislado)
  return {
    mac: '00:1A:2B:01:01:01',
    ip: '127.0.0.1',
    interfaceName: 'Fallback-LAN'
  };
}

module.exports = {
  getPhysicalMacAddress,
  normalizeMac,
  isVirtualInterface
};
