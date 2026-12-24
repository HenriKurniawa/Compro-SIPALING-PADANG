const { query, tx } = require('../config/db');
const { ApiError } = require('../utils/errors');
const { code, wib } = require('../utils/format');
const auth = require('./auth.service');
const push = require('./push.service');
const tracking = require('./tracking.service');
const realtime = require('./realtime');

/* ---------- Menu (UC-08, UC-23) ---------- */

const menuJson = (m) => ({ id: m.id, name: m.name, price: m.price, imageUrl: m.image_url ?? '', active: m.active });

async function listMenu({ includeInactive = false } = {}) {
  const { rows } = await query('SELECT * FROM menu_items WHERE active OR $1 ORDER BY sort_order, name', [includeInactive]);
  return rows.map(menuJson);
}

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function createMenu({ name, price, imageUrl }) {
  const id = slug(name);
  if (!id) throw new ApiError(400, 'Nama menu harus berisi huruf atau angka.');
  const { rows } = await query(
    `INSERT INTO menu_items (id, name, price, image_url, sort_order)
     VALUES ($1, $2, $3, $4, (SELECT coalesce(max(sort_order), 0) + 1 FROM menu_items)) RETURNING *`,
    [id, name, price, imageUrl],
  );
  return menuJson(rows[0]);
}

/** Kolom yang tidak dikirim tidak berubah. */
async function updateMenu(id, { name, price, imageUrl, active }) {
  const { rows } = await query(
    `UPDATE menu_items SET name = coalesce($2, name), price = coalesce($3, price),
            image_url = CASE WHEN $4 THEN $5 ELSE image_url END, active = coalesce($6, active), updated_at = now()
      WHERE id = $1 RETURNING *`,
    [id, name, price, imageUrl !== undefined, imageUrl ?? null, active],
  );
  if (!rows[0]) throw new ApiError(404, 'Menu tidak ditemukan.');
  return menuJson(rows[0]);
}

/** Dashboard Warehouse mengirim nama menu, jadi menu dicari dari id atau nama. */
async function resolveItems(db, items) {
  const { rows } = await db.query('SELECT id, name FROM menu_items');
  const resolved = items.map((item) => {
    const key = (item.menuId ?? item.menu).toLowerCase();
    const menu = rows.find((m) => m.id === key || m.name.toLowerCase() === key);
    if (!menu) throw new ApiError(400, `Menu "${item.menuId ?? item.menu}" tidak ada di daftar menu.`);
    return { ...item, id: menu.id, name: menu.name };
  });
  if (new Set(resolved.map((i) => i.id)).size !== resolved.length) {
    throw new ApiError(400, 'Menu yang sama tidak boleh ditulis dua kali.');
  }
  return resolved;
}

/* ---------- Stok gudang (UC-08, UC-09, UC-10) ---------- */

const lockBranch = (db, branchId) => db.query('SELECT 1 FROM branches WHERE id = $1 FOR UPDATE', [branchId]);

/** Sisa stok gudang = stok masuk - alokasi yang tidak dibatalkan. */
async function branchStock(db, branchId) {
  const { rows } = await db.query(
    `SELECT m.id, m.name, m.active,
            coalesce((SELECT sum(i.qty) FROM stock_in_items i JOIN stock_in s ON s.id = i.stock_in_id
                       WHERE i.menu_id = m.id AND s.branch_id = $1), 0)
          - coalesce((SELECT sum(i.qty) FROM stock_allocation_items i JOIN stock_allocations a ON a.id = i.allocation_id
                       WHERE i.menu_id = m.id AND a.branch_id = $1 AND a.status <> 'dibatalkan'), 0) AS stock
       FROM menu_items m ORDER BY m.sort_order, m.name`,
    [branchId],
  );
  return rows;
}

async function inventory(admin) {
  const rows = await branchStock({ query }, admin.branch_id);
  return Object.fromEntries(rows.filter((r) => r.active || r.stock).map((r) => [r.name, r.stock]));
}

async function listStockIn(admin) {
  const { rows } = await query(
    `SELECT s.*, u.name AS by_name,
            (SELECT json_agg(json_strip_nulls(json_build_object('menu', m.name, 'qty', i.qty, 'note', i.note)) ORDER BY m.sort_order)
               FROM stock_in_items i JOIN menu_items m ON m.id = i.menu_id WHERE i.stock_in_id = s.id) AS items
       FROM stock_in s JOIN users u ON u.id = s.recorded_by
      WHERE s.branch_id = $1 ORDER BY s.received_at DESC, s.id DESC LIMIT 500`,
    [admin.branch_id],
  );
  return rows.map((r) => ({ id: r.id, ...wib(r.received_at), by: r.by_name, items: r.items }));
}

async function addStockIn(admin, { date, time, items }) {
  const now = wib(new Date());
  const receivedAt = `${date ?? now.date}T${time ?? now.time}:00+07:00`;
  const id = await tx(async (db) => {
    const lines = await resolveItems(db, items);
    const { rows } = await db.query(`SELECT nextval('stock_in_seq') AS n`);
    const batchId = code('IN', rows[0].n);
    await db.query('INSERT INTO stock_in (id, branch_id, recorded_by, received_at) VALUES ($1, $2, $3, $4)', [
      batchId, admin.branch_id, admin.id, receivedAt,
    ]);
    for (const line of lines) {
      await db.query('INSERT INTO stock_in_items (stock_in_id, menu_id, qty, note) VALUES ($1, $2, $3, $4)', [
        batchId, line.id, line.qty, line.note,
      ]);
    }
    return batchId;
  });
  return (await listStockIn(admin)).find((b) => b.id === id) ?? { id };
}

/** Salah input bisa dihapus selama barangnya belum dialokasikan. */
async function deleteStockIn(admin, id) {
  await tx(async (db) => {
    await lockBranch(db, admin.branch_id);
    const { rowCount } = await db.query('DELETE FROM stock_in WHERE id = $1 AND branch_id = $2', [id, admin.branch_id]);
    if (!rowCount) throw new ApiError(404, 'Data stok masuk tidak ditemukan.');
    const short = (await branchStock(db, admin.branch_id)).find((m) => m.stock < 0);
    if (short) throw new ApiError(409, `Tidak bisa dihapus: ${short.name} dari stok ini sudah dialokasikan ke rider.`);
  });
}

/** Status di database -> label di dashboard Warehouse. */
function allocationLabel(row) {
  if (row.status === 'menunggu') return 'Menunggu';
  if (row.status === 'dibatalkan') return 'Ditolak';
  return row.allocated_date < wib(new Date()).date ? 'Selesai' : 'Berjalan';
}

const ALLOCATION_SQL = `
  SELECT a.*, u.cart_id, b.name AS branch,
         (SELECT json_agg(json_build_object('menuId', m.id, 'name', m.name, 'qty', i.qty) ORDER BY m.sort_order)
            FROM stock_allocation_items i JOIN menu_items m ON m.id = i.menu_id WHERE i.allocation_id = a.id) AS items
    FROM stock_allocations a JOIN users u ON u.id = a.rider_id JOIN branches b ON b.id = a.branch_id`;

const stockOutJson = (r) => ({
  id: r.id,
  date: r.allocated_date,
  riderId: r.rider_id,
  gerobak: r.cart_id,
  status: allocationLabel(r),
  items: r.items.map(({ name, qty }) => ({ menu: name, qty })),
});

const riderAllocationJson = (r) => ({
  id: r.id, createdAt: r.created_at, warehouse: r.branch, status: r.status, items: r.items,
});

async function listStockOut(admin) {
  const { rows } = await query(`${ALLOCATION_SQL} WHERE a.branch_id = $1 ORDER BY a.created_at DESC LIMIT 500`, [
    admin.branch_id,
  ]);
  return rows.map(stockOutJson);
}

async function addStockOut(admin, { date, riderId, items }) {
  const id = await tx(async (db) => {
    await lockBranch(db, admin.branch_id); // dua alokasi bersamaan tidak boleh melebihi stok gudang
    const rider = await branchRider(db, admin, riderId);
    const lines = await resolveItems(db, items);
    const stock = new Map((await branchStock(db, admin.branch_id)).map((m) => [m.id, m.stock]));
    for (const line of lines) {
      if (line.qty > stock.get(line.id)) {
        throw new ApiError(409, `Stok gudang ${line.name} tinggal ${stock.get(line.id)} porsi.`);
      }
    }
    const { rows } = await db.query(`SELECT nextval('allocation_seq') AS n`);
    const allocationId = code('OUT', rows[0].n);
    await db.query(
      `INSERT INTO stock_allocations (id, branch_id, rider_id, allocated_by, allocated_date) VALUES ($1, $2, $3, $4, $5)`,
      [allocationId, admin.branch_id, rider.id, admin.id, date ?? wib(new Date()).date],
    );
    for (const line of lines) {
      await db.query('INSERT INTO stock_allocation_items (allocation_id, menu_id, qty) VALUES ($1, $2, $3)', [
        allocationId, line.id, line.qty,
      ]);
    }
    return allocationId;
  });
  const { rows } = await query(`${ALLOCATION_SQL} WHERE a.id = $1`, [id]);
  realtime.sendToUser(riderId, 'stock:allocated', { allocation: riderAllocationJson(rows[0]) });
  void push.sendToUser(riderId, 'Kiriman stok dari gudang', 'Cek jumlahnya, lalu konfirmasi di Stok Gerobak.');
  return stockOutJson(rows[0]);
}

async function cancelStockOut(admin, id) {
  const { rowCount } = await query(
    `UPDATE stock_allocations SET status = 'dibatalkan' WHERE id = $1 AND branch_id = $2 AND status = 'menunggu'`,
    [id, admin.branch_id],
  );
  if (!rowCount) throw new ApiError(409, 'Alokasi tidak ditemukan atau sudah dikonfirmasi rider.');
}

/* ---------- Rider binaan gudang (UC-12) ---------- */

async function branchRider(db, admin, riderId) {
  const { rows } = await db.query(
    `SELECT * FROM users WHERE id = $1 AND role = 'rider' AND branch_id = $2 AND deleted_at IS NULL`,
    [riderId, admin.branch_id],
  );
  if (!rows[0]) throw new ApiError(404, 'Rider tidak ditemukan di gudang ini.');
  return rows[0];
}

async function listRiders(admin) {
  const { rows } = await query(
    `SELECT u.*, s.id IS NOT NULL AS working FROM users u
       LEFT JOIN rider_shifts s ON s.rider_id = u.id AND s.ended_at IS NULL
      WHERE u.role = 'rider' AND u.branch_id = $1 AND u.deleted_at IS NULL ORDER BY u.name`,
    [admin.branch_id],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    gerobak: r.cart_id,
    phone: r.phone,
    username: r.username ?? '',
    status: r.active ? (r.working ? 'Keliling' : 'Aktif') : 'Nonaktif',
  }));
}

async function registerRider(admin, data) {
  const rider = await auth.createUser({ ...data, role: 'rider', branchId: admin.branch_id });
  return (await listRiders(admin)).find((r) => r.id === rider.id);
}

async function updateRider(admin, riderId, { name, phone, cartId, active, password }) {
  await branchRider({ query }, admin, riderId);
  const passwordHash = password ? await auth.hashPassword(password) : null;
  await query(
    `UPDATE users SET name = coalesce($2, name), phone = coalesce($3, phone), cart_id = coalesce(upper($4), cart_id),
            active = coalesce($5, active), password_hash = coalesce($6, password_hash),
            token_version = token_version + CASE WHEN $6::text IS NOT NULL THEN 1 ELSE 0 END
      WHERE id = $1`,
    [riderId, name, phone, cartId, active, passwordHash],
  );
  if (active === false) await tracking.setWorking(riderId, false);
  if (active === false || password) {
    await push.forgetUser(riderId);
    realtime.closeUser(riderId);
  }
  return (await listRiders(admin)).find((r) => r.id === riderId);
}

/* ---------- Stok gerobak (UC-35) ---------- */

async function riderMenu(riderId) {
  const { rows } = await query(
    `SELECT m.id, m.name, m.price, m.image_url, coalesce(s.stock, 0) AS stock
       FROM menu_items m LEFT JOIN rider_stock s ON s.menu_id = m.id AND s.rider_id = $1
      WHERE m.active ORDER BY m.sort_order, m.name`,
    [riderId],
  );
  return rows.map((m) => ({
    id: m.id, name: m.name, price: m.price, stock: m.stock, ...(m.image_url ? { imageUrl: m.image_url } : {}),
  }));
}

/** Mengubah stok gerobak dan mencatat riwayatnya. next = fungsi dari stok lama ke stok baru. */
async function setRiderStock(db, riderId, menuId, next, reason, allocationId = null) {
  await db.query('INSERT INTO rider_stock (rider_id, menu_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [riderId, menuId]);
  const { rows } = await db.query('SELECT stock FROM rider_stock WHERE rider_id = $1 AND menu_id = $2 FOR UPDATE', [
    riderId, menuId,
  ]);
  const before = rows[0].stock;
  const after = next(before);
  if (after === before) return;
  await db.query('UPDATE rider_stock SET stock = $3, updated_at = now() WHERE rider_id = $1 AND menu_id = $2', [
    riderId, menuId, after,
  ]);
  await db.query(
    `INSERT INTO rider_stock_logs (rider_id, menu_id, stock_before, stock_after, reason, allocation_id)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [riderId, menuId, before, after, reason, allocationId],
  );
}

const byId = (a, b) => (a.menuId < b.menuId ? -1 : 1); // urutan kunci tetap, mencegah deadlock

async function updateRiderStock(riderId, stocks) {
  await tx(async (db) => {
    const { rows } = await db.query('SELECT id FROM menu_items WHERE id = ANY($1)', [stocks.map((s) => s.menuId)]);
    if (rows.length !== stocks.length) throw new ApiError(400, 'Menu tidak ditemukan.');
    for (const { menuId, stock } of [...stocks].sort(byId)) {
      await setRiderStock(db, riderId, menuId, () => stock, 'koreksi');
    }
  });
  return riderMenu(riderId);
}

async function riderAllocations(riderId) {
  const { rows } = await query(
    `${ALLOCATION_SQL} WHERE a.rider_id = $1 AND a.status <> 'dibatalkan' ORDER BY a.created_at DESC LIMIT 50`,
    [riderId],
  );
  return rows.map(riderAllocationJson);
}

/** Stok gerobak bertambah saat rider mengonfirmasi. Konfirmasi ulang tidak menambah stok lagi. */
async function confirmAllocation(riderId, id) {
  await tx(async (db) => {
    const { rows } = await db.query('SELECT * FROM stock_allocations WHERE id = $1 AND rider_id = $2 FOR UPDATE', [
      id, riderId,
    ]);
    if (!rows[0]) throw new ApiError(404, 'Kiriman stok tidak ditemukan.');
    if (rows[0].status === 'dibatalkan') throw new ApiError(409, 'Kiriman stok ini sudah dibatalkan gudang.');
    if (rows[0].status === 'dikonfirmasi') return;
    await db.query(`UPDATE stock_allocations SET status = 'dikonfirmasi', confirmed_at = now() WHERE id = $1`, [id]);
    const { rows: items } = await db.query(
      'SELECT menu_id AS "menuId", qty FROM stock_allocation_items WHERE allocation_id = $1', [id],
    );
    for (const { menuId, qty } of items.sort(byId)) {
      await setRiderStock(db, riderId, menuId, (stock) => stock + qty, 'alokasi', id);
    }
  });
  const { rows } = await query(`${ALLOCATION_SQL} WHERE a.id = $1`, [id]);
  return riderAllocationJson(rows[0]);
}

async function riderStockHistory(admin, riderId) {
  await branchRider({ query }, admin, riderId);
  const { rows } = await query(
    `SELECT l.*, m.name FROM rider_stock_logs l JOIN menu_items m ON m.id = l.menu_id
      WHERE l.rider_id = $1 ORDER BY l.id DESC LIMIT 200`,
    [riderId],
  );
  return {
    stock: await riderMenu(riderId),
    history: rows.map((l) => ({
      menu: l.name, before: l.stock_before, after: l.stock_after, reason: l.reason,
      allocationId: l.allocation_id, createdAt: l.created_at,
    })),
  };
}

/* ---------- Laporan setoran (UC-11) ---------- */

/** Satu baris per rider per hari. Hanya pesanan selesai yang dihitung. */
async function settlementReport(admin, { from, to, riderId }) {
  const { rows } = await query(
    `WITH sales AS (
       SELECT o.id, o.rider_id, (o.completed_at AT TIME ZONE 'Asia/Jakarta')::date AS day, o.total, o.discount, p.method
         FROM orders o JOIN payments p ON p.order_id = o.id JOIN users u ON u.id = o.rider_id
        WHERE o.status = 'selesai' AND u.branch_id = $1 AND ($4::text IS NULL OR o.rider_id = $4)
          AND ($2::date IS NULL OR (o.completed_at AT TIME ZONE 'Asia/Jakarta')::date >= $2)
          AND ($3::date IS NULL OR (o.completed_at AT TIME ZONE 'Asia/Jakarta')::date <= $3)
     ), items AS (
       SELECT s.rider_id, s.day, i.name, i.price, sum(i.qty) AS qty
         FROM sales s JOIN order_items i ON i.order_id = s.id GROUP BY 1, 2, 3, 4
     )
     SELECT s.rider_id, s.day, count(*) AS transactions, sum(s.total) AS total, sum(s.discount) AS discount,
            coalesce(sum(s.total) FILTER (WHERE s.method = 'tunai'), 0) AS cash,
            coalesce(sum(s.total) FILTER (WHERE s.method = 'qris'), 0) AS qris,
            (SELECT json_agg(json_build_object('menu', i.name, 'qty', i.qty, 'price', i.price) ORDER BY i.name)
               FROM items i WHERE i.rider_id = s.rider_id AND i.day = s.day) AS items
       FROM sales s GROUP BY s.rider_id, s.day ORDER BY s.day DESC, s.rider_id LIMIT 1000`,
    [admin.branch_id, from ?? null, to ?? null, riderId ?? null],
  );
  return rows.map((r) => ({
    id: `PB-${r.day.replaceAll('-', '')}-${r.rider_id}`,
    riderId: r.rider_id,
    date: r.day,
    items: r.items,
    transactions: r.transactions,
    discount: r.discount,
    cash: r.cash,
    qris: r.qris,
    total: r.total,
  }));
}

module.exports = {
  listMenu, createMenu, updateMenu, inventory, listStockIn, addStockIn, deleteStockIn, listStockOut, addStockOut,
  cancelStockOut, listRiders, registerRider, updateRider, riderMenu, updateRiderStock, riderAllocations,
  confirmAllocation, riderStockHistory, settlementReport,
};
