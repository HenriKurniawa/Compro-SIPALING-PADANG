const pg = require('pg');
const config = require('./index');

pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value); // DATE tetap "2026-12-24"
pg.types.setTypeParser(pg.types.builtins.INT8, Number); // count() dan sum() menjadi number

const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 20 });
pool.on('error', (err) => console.error('Koneksi PostgreSQL terputus:', err.message));

/** Menjalankan fn(client) di dalam satu transaksi database. */
async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, tx, query: (text, params) => pool.query(text, params) };
