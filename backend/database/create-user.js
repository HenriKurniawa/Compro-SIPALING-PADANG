// Membuat akun Admin Warehouse atau Korlap (tidak ada pendaftaran publik untuk role ini).
// Contoh: USER_PASSWORD='...' npm run user:create -- --role korlap --name "Ari" --email ari@contoh.id --username ari --branch Darmo
const { parseArgs } = require('node:util');
const { pool, query } = require('../src/config/db');
const auth = require('../src/services/auth.service');
const { normalizePhone } = require('../src/utils/format');
const { validate, newPassword } = require('../src/utils/validate');

/** Admin Warehouse dan Korlap yang lupa password: --reset --username ari */
async function resetPassword({ username }) {
  const password = validate(newPassword, process.env.USER_PASSWORD ?? '');
  const { rows } = await query(
    `UPDATE users SET password_hash = $2, token_version = token_version + 1
      WHERE role IN ('warehouse', 'korlap') AND lower(username) = lower($1) AND deleted_at IS NULL RETURNING id, username`,
    [username ?? '', await auth.hashPassword(password)],
  );
  if (!rows[0]) throw new Error('--username tidak ditemukan.');
  console.log(`Password ${rows[0].username} (${rows[0].id}) sudah diganti.`);
}

async function main() {
  const option = { type: 'string' };
  const { values } = parseArgs({
    options: { role: option, name: option, email: option, username: option, phone: option, branch: option, reset: { type: 'boolean' } },
  });
  if (values.reset) return resetPassword(values);
  if (!['warehouse', 'korlap'].includes(values.role)) throw new Error('--role harus warehouse atau korlap.');
  if (!values.name || !values.username) throw new Error('--name dan --username wajib diisi.');
  const password = validate(newPassword, process.env.USER_PASSWORD ?? '');
  const { rows } = await query('SELECT id FROM branches WHERE lower(name) = lower($1)', [values.branch ?? '']);
  if (!rows[0]) throw new Error('--branch tidak ditemukan (Kertajaya atau Darmo).');
  const user = await auth.createUser({
    role: values.role, name: values.name, email: values.email ?? null, username: values.username, password,
    phone: values.phone ? normalizePhone(values.phone) : null, branchId: rows[0].id,
  });
  console.log(`Akun ${user.role} dibuat: ${user.username} (${user.id})`);
}

main()
  .catch((err) => {
    console.error('Gagal membuat akun:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
    await require('../src/config/kv').close();
  });
