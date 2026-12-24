// Mengisi data contoh untuk demo dan development. Dilewati bila sudah ada akun di database.
const { pool, query } = require('../src/config/db');
const auth = require('../src/services/auth.service');
const warehouse = require('../src/services/warehouse.service');

const PASSWORD = 'naspad2026';

const MENU = [
  ['nasi', 'Nasi Putih', 5000],
  ['rendang', 'Rendang Sapi', 18000],
  ['dendeng', 'Dendeng Balado', 17000],
  ['gulai', 'Ayam Gulai', 10000],
  ['ayampop', 'Ayam Pop', 10000],
  ['telor', 'Telor Balado', 7000],
  ['perkedel', 'Perkedel Kentang', 5000],
];

async function seed() {
  const { rows: existing } = await query('SELECT count(*) AS n FROM users');
  if (existing[0].n > 0) return console.log('Data contoh dilewati: database sudah berisi akun.');

  const { rows: branches } = await query('SELECT id, name FROM branches');
  const branch = (name) => branches.find((b) => b.name === name).id;
  const add = (user) => auth.createUser({ password: PASSWORD, ...user });

  for (const [i, [id, name, price]] of MENU.entries()) {
    await query('INSERT INTO menu_items (id, name, price, sort_order) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [
      id, name, price, i + 1,
    ]);
  }

  // Satu akun contoh per role untuk login dari landing page.
  const admin = await add({
    role: 'warehouse', name: 'Admin Kertajaya', email: 'adminwarehouse@gmail.com', username: 'admin',
    phone: '6281277889100', branchId: branch('Kertajaya'),
  });
  await add({
    role: 'korlap', name: 'Ari Rahman', email: 'korlap@gmail.com', username: 'korlap.kertajaya',
    phone: '6281277881100', branchId: branch('Kertajaya'),
  });
  const rider = await add({
    role: 'rider', name: 'Budi Santoso', email: 'rider@gmail.com', username: 'budi.grb012',
    phone: '6281234567890', branchId: branch('Kertajaya'), cartId: 'GRB-012',
  });
  await add({ role: 'customer', name: 'Dinda Putri', email: 'customer@gmail.com', phone: '6281298765432' });

  await add({
    role: 'rider', name: 'Sinta Maharani', username: 'sinta.grb007', phone: '6281322114455',
    branchId: branch('Kertajaya'), cartId: 'GRB-007',
  });
  await add({
    role: 'warehouse', name: 'Admin Darmo', username: 'admin.darmo', phone: '6281388992233', branchId: branch('Darmo'),
  });

  await warehouse.addStockIn(admin, { items: MENU.map(([menuId]) => ({ menuId, qty: 200 })) });
  const first = await warehouse.addStockOut(admin, {
    riderId: rider.id, items: MENU.map(([menuId]) => ({ menuId, qty: 20 })),
  });
  await warehouse.confirmAllocation(rider.id, first.id);
  // Kiriman kedua sengaja belum dikonfirmasi supaya alur konfirmasi rider bisa dicoba.
  await warehouse.addStockOut(admin, {
    riderId: rider.id, items: [{ menuId: 'telor', qty: 6 }, { menuId: 'perkedel', qty: 10 }],
  });
  console.log(`Data contoh dibuat. Password semua akun contoh: ${PASSWORD}`);
}

module.exports = { seed, PASSWORD };

if (require.main === module) {
  seed()
    .catch((err) => {
      console.error('Gagal mengisi data contoh:', err.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
      await require('../src/config/kv').close();
    });
}
