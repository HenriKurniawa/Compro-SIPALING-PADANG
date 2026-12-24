// Menjalankan file SQL di database/migrations yang belum pernah dijalankan, sesuai urutan nama.
const fs = require('node:fs');
const path = require('node:path');
const { pool, tx } = require('../src/config/db');

const DIR = path.join(__dirname, 'migrations');

async function migrate() {
  await tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(727401)'); // cegah dua proses migrasi bersamaan
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())');
    const { rows } = await db.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((r) => r.name));
    for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()) {
      if (applied.has(file)) continue;
      await db.query(fs.readFileSync(path.join(DIR, file), 'utf8'));
      await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      console.log(`Migrasi selesai: ${file}`);
    }
  });
}

module.exports = { migrate };

if (require.main === module) {
  migrate()
    .catch((err) => {
      console.error('Migrasi gagal:', err.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
