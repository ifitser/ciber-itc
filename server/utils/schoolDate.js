const zone = 'America/Cancun';
function today() { return new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date()); }
function time() { return new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date()); }
function dateDay(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Selecciona una fecha válida.');
  const parsed = new Date(date + 'T12:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw Error('Selecciona una fecha válida.');
  return parsed.getUTCDay() || 7;
}
module.exports = { today, time, dateDay };
