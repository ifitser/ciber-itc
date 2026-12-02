const express = require('express');
const path = require('path');
const crypto = require('crypto');
const db = require('../config/db');
const router = express.Router();
async function current() {
  const rows = await db.query('SELECT setting_value FROM app_settings WHERE setting_key = ?', ['wallpaper']);
  return rows.length ? JSON.parse(rows[0].setting_value) : null;
}
router.get('/wallpaper', async (req, res) => {
  try { const value = await current(); res.json({ success: true, url: '/api/settings/wallpaper/image?v=' + (value?.version || 'default') }); }
  catch { res.status(500).json({ success: false, message: 'No se pudo cargar el fondo.' }); }
});
router.get('/wallpaper/image', async (req, res) => {
  try {
    const value = await current(); res.set('Cache-Control', 'no-cache');
    if (!value) return res.sendFile(path.join(__dirname, '../public/assets/lockscreen-default.png'));
    res.type(value.type).send(Buffer.from(value.data, 'base64'));
  } catch { res.sendStatus(500); }
});
router.post('/wallpaper', express.raw({ type: 'application/octet-stream', limit: '5mb' }), async (req, res) => {
  try {
    const image = req.body;
    if (!Buffer.isBuffer(image)) throw Error('Selecciona una imagen PNG o JPEG.');
    const png = image.length > 24 && image.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    const jpeg = image.length > 4 && image[0] === 255 && image[1] === 216 && image[image.length - 2] === 255 && image[image.length - 1] === 217;
    if (!png && !jpeg) throw Error('Solo se permiten imágenes PNG o JPEG (máximo 5 MB).');
    const version = crypto.randomUUID();
    const value = JSON.stringify({ type: png ? 'image/png' : 'image/jpeg', data: image.toString('base64'), version });
    await db.transaction(async () => {
      await db.query('DELETE FROM app_settings WHERE setting_key = ?', ['wallpaper']);
      await db.query('INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?)', ['wallpaper', value]);
    });
    const url = '/api/settings/wallpaper/image?v=' + version;
    req.app.get('io')?.emit('settings:wallpaper', { url });
    res.json({ success: true, url });
  } catch (error) { res.status(400).json({ success: false, message: error.message }); }
});
router.use((error, req, res, next) => res.status(error.status || 400).json({ success: false, message: 'La imagen supera el límite de 5 MB o no es válida.' }));
module.exports = router;
