const db = require('../config/db');
(async () => { try { await db.initDatabase(); await db.seedDatabase(); } finally { await db.close(); } })().catch(error => { console.error(error.message); process.exitCode = 1; });
