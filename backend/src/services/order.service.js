const jwt = require('jsonwebtoken');
const config = require('../config');
const { query, tx } = require('../config/db');
const { ApiError } = require('../utils/errors');
const { code, distanceKm, round2, rupiah } = require('../utils/format');
const { dynamicQris } = require('../utils/qris');
const { ORDER_SQL, ACTIVE, forCustomer, forRider, asTransaction } = require('../models/order');
const push = require('./push.service');
const loyalty = require('./loyalty.service');
const tracking = require('./tracking.service');
const realtime = require('./realtime');
const whatsapp = require('./whatsapp.service');

/* ---------- Bantuan ---------- */

async function load(id) {
  const { rows } = await query(`${ORDER_SQL} WHERE o.id = $1`, [id]);
  return rows[0];
}

/** Mengunci pesanan milik user ini. Pesanan orang lain dianggap tidak ada. */
async function lock(db, id, user) {
  const { rows } = await db.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
  const order = rows[0];
  if (!order || ![order.customer_id, order.rider_id].includes(user.id)) {
    throw new ApiError(404, 'Pesanan tidak ditemukan.');
  }
  return order;
}

const assertStatus = (order, allowed, message) => {
  if (!allowed.includes(order.status)) throw new ApiError(409, message);
};

const setStatus = (db, id, status) =>
  db.query(
    `UPDATE orders SET status = $2, updated_at = now(),
            completed_at = CASE WHEN $2 = 'selesai' THEN now() END WHERE id = $1`,
    [id, status],
  );

/** Tautan pembayaran untuk customer selama status menunggu_bayar. */
function paymentUrl(order) {
  if (config.demoMode) {
    const token = jwt.sign({ purpose: 'demo-payment', order: order.id }, config.jwtSecret, { expiresIn: '2h' });
    return `${config.publicApiUrl}/demo/whatsapp?token=${token}`;
  }
  const message = `Halo, saya mau konfirmasi pembayaran pesanan ${order.id} (${rupiah(order.total)})`;
  // Tanpa WhatsApp Business API, chat diarahkan langsung ke nomor Rider (SRS FR-ORD-02).
  const number = config.whatsapp.enabled ? config.whatsapp.number : order.rider_phone;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

async function presentForCustomer(rows) {
  return Promise.all(
    rows.map(async (row) =>
      forCustomer(row, {
        cartLocation: ACTIVE.includes(row.status) ? await tracking.activePosition(row.rider_id) : null,
        whatsappUrl: row.status === 'menunggu_bayar' ? paymentUrl(row) : null,
      }),
    ),
  );
}

const present = async (row, user) => (user.role === 'rider' ? forRider(row) : (await presentForCustomer([row]))[0]);

/** Memberi tahu customer dan rider yang sedang terhubung lewat WebSocket. */
async function notify(row, customerEvent = 'order:updated') {
  const [customerView] = await presentForCustomer([row]);
  realtime.sendToUser(row.customer_id, customerEvent, { order: customerView });
  realtime.sendToUser(row.rider_id, 'order:updated', { order: forRider(row) });
}

const CUSTOMER_PUSH = {
  menunggu_menu: (o) => ['Rider menerima panggilanmu', `Pilih menu untuk pesanan ${o.id}.`],
  menunggu_bayar: (o) => ['Pesananmu diterima', `Bayar pesanan ${o.id} supaya rider mulai menyiapkannya.`],
  ditolak: (o) => ['Pesanan ditolak', o.reject_reason ?? 'Coba pesan dari gerobak lain.'],
  kedaluwarsa: (o) => ['Pesanan ditutup', `${o.reject_reason ?? 'Waktu habis'}. Kamu bisa memesan lagi.`],
  diproses: (o) => ['Pembayaran dikonfirmasi', `Pesanan ${o.id} sedang disiapkan.`],
  diantar: (o) => ['Pesanan sedang diantar', `Rider menuju lokasimu membawa pesanan ${o.id}.`],
  selesai: () => ['Pesanan selesai', 'Kamu dapat 1 poin. Selamat makan!'],
};
const RIDER_PUSH = {
  verifikasi: (o) => ['Cek pembayaran', `Customer sudah mengirim pembayaran ${o.id} (${rupiah(o.total)}).`],
  dibatalkan: (o) => ['Pesanan dibatalkan', `Customer membatalkan ${o.id}.`],
  kedaluwarsa: (o) => ['Pesanan ditutup', `${o.id} ditutup karena waktunya habis.`],
};

/** Notifikasi HP saat status berubah. Tidak ditunggu supaya respon tetap cepat. */
function pushStatus(row) {
  const customer = CUSTOMER_PUSH[row.status]?.(row);
  const rider = RIDER_PUSH[row.status]?.(row);
  if (customer) void push.sendToUser(row.customer_id, ...customer, { orderId: row.id });
  if (rider) void push.sendToUser(row.rider_id, ...rider, { orderId: row.id });
}

/** Mengunci pesanan, menjalankan perubahan, lalu mengirim notifikasi setelah transaksi tersimpan. */
async function change(id, user, fn, event) {
  const before = await tx(async (db) => {
    const order = await lock(db, id, user);
    await fn(db, order);
    return order.status;
  });
  const row = await load(id);
  if (row.status !== before) pushStatus(row);
  await notify(row, event);
  return present(row, user);
}

/** Mengisi harga dari master menu dan memastikan stok gerobak cukup. */
async function priceItems(db, riderId, items, { checkStock }) {
  const { rows } = await db.query(
    `SELECT m.id, m.name, m.price, coalesce(s.stock, 0) AS stock
       FROM menu_items m LEFT JOIN rider_stock s ON s.menu_id = m.id AND s.rider_id = $1
      WHERE m.active AND m.id = ANY($2)`,
    [riderId, items.map((i) => i.menuId)],
  );
  const menu = new Map(rows.map((m) => [m.id, m]));
  return items.map(({ menuId, qty }) => {
    const m = menu.get(menuId);
    if (!m) throw new ApiError(400, 'Menu tidak tersedia.');
    if (checkStock && m.stock < qty) throw new ApiError(409, `Stok ${m.name} tinggal ${m.stock} porsi.`);
    return { menuId, name: m.name, price: m.price, qty };
  });
}

const sum = (lines) => lines.reduce((total, line) => total + line.price * line.qty, 0);

async function saveItems(db, orderId, lines) {
  for (const line of lines) {
    await db.query('INSERT INTO order_items (order_id, menu_id, name, price, qty) VALUES ($1, $2, $3, $4, $5)', [
      orderId, line.menuId, line.name, line.price, line.qty,
    ]);
  }
}

function assertMinimum(type, subtotal) {
  if (type === 'antar' && subtotal < config.minOrderAntar) {
    throw new ApiError(400, `Minimum pembelian untuk diantar ${rupiah(config.minOrderAntar)}.`);
  }
}

const RICE_ID = 'nasi';

/** Reward = 1 paket nasi + lauk: satu porsi lauk yang dipilih, ditambah satu nasi bila ikut dipesan. Harga asli tetap di order_items. */
async function applyReward(db, customerId, orderId, menuId, lines) {
  const line = lines.find((l) => l.menuId === menuId);
  if (!line || menuId === RICE_ID) throw new ApiError(400, 'Pilih lauk gratis dari menu yang dipesan.');
  const discount = line.price + (lines.find((l) => l.menuId === RICE_ID)?.price ?? 0);
  await loyalty.takeReward(db, customerId, orderId);
  await db.query('UPDATE orders SET reward_menu_id = $2, discount = $3, updated_at = now() WHERE id = $1', [
    orderId, menuId, discount,
  ]);
  return discount;
}

/* ---------- Pesanan online ---------- */

/**
 * Dua urutan pemesanan didukung:
 * - items diisi: customer memilih menu dulu (aplikasi saat ini);
 * - items kosong: rider menerima dulu, lalu customer memilih menu lewat PUT /orders/:id/items (SDD M04).
 */
async function createOrder(user, { cartId, type, items, location, address, note }) {
  const rider = await tracking.findCart(cartId);
  const cartPosition = await tracking.activePosition(rider.id);
  if (!cartPosition) throw new ApiError(409, 'Gerobak sedang tidak aktif. Pilih gerobak lain.');

  const distance = location ? distanceKm(location, cartPosition) : null;
  if (type === 'antar') {
    if (!address) throw new ApiError(400, 'Alamat pengantaran wajib diisi.');
    if (!location) throw new ApiError(400, 'Aktifkan lokasi supaya gerobak bisa menemukan kamu.');
    if (distance > config.radiusKm) {
      throw new ApiError(400, `Lokasi kamu di luar jangkauan ${config.radiusKm} km dari gerobak.`);
    }
  }

  const id = await tx(async (db) => {
    const lines = items ? await priceItems(db, rider.id, items, { checkStock: true }) : [];
    if (items) assertMinimum(type, sum(lines));
    const { rows: seq } = await db.query(`SELECT nextval('order_seq') AS n`);
    const orderId = code('ORD', seq[0].n);
    await db.query(
      `INSERT INTO orders (id, channel, customer_id, rider_id, type, status, address, note, lat, lng, distance_km, subtotal)
       VALUES ($1, 'online', $2, $3, $4, 'menunggu_rider', $5, $6, $7, $8, $9, $10)`,
      [orderId, user.id, rider.id, type, type === 'antar' ? address : null, note, location?.lat, location?.lng,
        distance === null ? null : round2(distance), sum(lines)],
    );
    await saveItems(db, orderId, lines);
    return orderId;
  }).catch((err) => {
    if (err.constraint === 'orders_one_active_key') {
      throw new ApiError(409, 'Kamu masih punya pesanan aktif. Selesaikan dulu ya.');
    }
    throw err;
  });

  const row = await load(id);
  realtime.sendToUser(rider.id, 'order:requested', { order: forRider(row) });
  void push.sendToUser(rider.id, 'Pesanan baru', `${user.name} memesan, ${type === 'antar' ? 'minta diantar' : 'ambil di gerobak'}. Buka untuk menjawab.`, { orderId: id });
  return present(row, user);
}

const chooseItems = (id, user, items) =>
  change(id, user, async (db, order) => {
    assertStatus(order, ['menunggu_menu'], 'Menu belum bisa dipilih atau sudah dikirim.');
    const lines = await priceItems(db, order.rider_id, items, { checkStock: true });
    assertMinimum(order.type, sum(lines));
    await saveItems(db, id, lines);
    await db.query('UPDATE orders SET subtotal = $2 WHERE id = $1', [id, sum(lines)]);
    await setStatus(db, id, 'menunggu_bayar');
  });

const useReward = (id, user, menuId) =>
  change(id, user, async (db, order) => {
    if (order.reward_menu_id) throw new ApiError(409, 'Reward sudah dipakai di pesanan ini.');
    assertStatus(order, ['menunggu_rider', 'menunggu_bayar'], 'Reward hanya bisa dipakai sebelum pembayaran.');
    const { rows } = await db.query('SELECT menu_id AS "menuId", price FROM order_items WHERE order_id = $1', [id]);
    await applyReward(db, order.customer_id, id, menuId, rows);
  });

const cancelOrder = (id, user) =>
  change(id, user, async (db, order) => {
    assertStatus(order, ['menunggu_rider', 'menunggu_menu', 'menunggu_bayar'],
      'Pesanan sudah diproses rider, tidak bisa dibatalkan.');
    await setStatus(db, id, 'dibatalkan');
    await loyalty.returnReward(db, order);
  });

const acceptOrder = (id, user) =>
  change(id, user, async (db, order) => {
    assertStatus(order, ['menunggu_rider'], 'Permintaan ini sudah tidak menunggu jawaban.');
    const { rowCount } = await db.query('SELECT 1 FROM order_items WHERE order_id = $1 LIMIT 1', [id]);
    await setStatus(db, id, rowCount ? 'menunggu_bayar' : 'menunggu_menu');
  });

const rejectOrder = (id, user, { reason, note }) =>
  change(id, user, async (db, order) => {
    assertStatus(order, ['menunggu_rider'], 'Permintaan ini sudah tidak menunggu jawaban.');
    await setStatus(db, id, 'ditolak');
    await db.query('UPDATE orders SET reject_reason = $2 WHERE id = $1', [id, note ? `${reason}: ${note}` : reason]);
    await loyalty.returnReward(db, order);
  }, 'order:rejected');

/** Mencatat metode bayar pilihan customer, lalu menunggu rider memeriksa. */
async function recordPayment(db, order, method) {
  assertStatus(order, ['menunggu_bayar'], 'Pesanan ini tidak sedang menunggu pembayaran.');
  await db.query('INSERT INTO payments (order_id, method, amount) VALUES ($1, $2, $3)', [
    order.id, method, order.subtotal - order.discount,
  ]);
  await setStatus(db, order.id, 'verifikasi');
}

const choosePayment = (id, user, method) => change(id, user, (db, order) => recordPayment(db, order, method));

const verifyPayment = async (id, user) => {
  const result = await change(id, user, async (db, order) => {
    assertStatus(order, ['verifikasi'], 'Pembayaran belum dikonfirmasi customer atau sudah diverifikasi.');
    await db.query('UPDATE payments SET verified_by = $2, verified_at = now() WHERE order_id = $1', [id, user.id]);
    await setStatus(db, id, 'diproses');
  });
  await whatsapp.sendText(result.customerPhone, `Pembayaran ${id} sudah diterima. Pesananmu sedang disiapkan.`, id);
  return result;
};

const deliverOrder = (id, user) =>
  change(id, user, async (db, order) => {
    if (order.type !== 'antar') throw new ApiError(409, 'Pesanan Pick Up tidak perlu diantar.');
    assertStatus(order, ['diproses'], 'Pesanan belum siap diantar.');
    await setStatus(db, id, 'diantar');
  });

const completeOrder = (id, user) =>
  change(id, user, async (db, order) => {
    assertStatus(order, [order.type === 'antar' ? 'diantar' : 'diproses'], 'Pesanan belum bisa diselesaikan.');
    await setStatus(db, id, 'selesai');
    await loyalty.addTransaction(db, order);
  });

/** Permintaan yang tidak dijawab atau tidak dibayar ditutup otomatis. */
async function expireOrders() {
  const expired = await tx(async (db) => {
    const { rows } = await db.query(
      `UPDATE orders SET status = 'kedaluwarsa', updated_at = now(),
              reject_reason = CASE status WHEN 'menunggu_rider' THEN 'Rider tidak merespons'
                                          ELSE 'Waktu pembayaran habis' END
        WHERE id IN (SELECT id FROM orders
                      WHERE (status = 'menunggu_rider' AND updated_at < now() - make_interval(mins => $1))
                         OR (status IN ('menunggu_menu', 'menunggu_bayar') AND updated_at < now() - make_interval(mins => $2))
                      FOR UPDATE SKIP LOCKED)
        RETURNING *`,
      [config.orderResponseMinutes, config.orderPaymentMinutes],
    );
    for (const order of rows) await loyalty.returnReward(db, order);
    return rows;
  });
  for (const { id } of expired) {
    const row = await load(id);
    pushStatus(row);
    await notify(row);
  }
  return expired.length;
}

async function getOrder(id, user) {
  const row = await load(id);
  if (!row || ![row.customer_id, row.rider_id].includes(user.id)) throw new ApiError(404, 'Pesanan tidak ditemukan.');
  return present(row, user);
}

async function customerOrders(user, { active }) {
  const { rows } = await query(
    `${ORDER_SQL} WHERE o.customer_id = $1 AND o.channel = 'online' AND o.status = ANY($2)
      ORDER BY o.created_at DESC LIMIT 200`,
    [user.id, active ? ACTIVE : ['selesai', 'ditolak', 'kedaluwarsa']],
  );
  return presentForCustomer(rows);
}

async function riderOrders(user, statuses) {
  const { rows } = await query(
    `${ORDER_SQL} WHERE o.rider_id = $1 AND o.channel = 'online' AND o.status = ANY($2)
      ORDER BY o.created_at DESC LIMIT 200`,
    [user.id, statuses.map((s) => (s === 'baru' ? 'menunggu_rider' : s))],
  );
  return rows.map(forRider);
}

/* ---------- Pesanan offline ---------- */

async function createOffline(user, { items, method, cashReceived, memberPhone, rewardMenuId }) {
  const id = await tx(async (db) => {
    const lines = await priceItems(db, user.id, items, { checkStock: false }); // stok diperbarui manual (UC-35)
    let customerId = null;
    if (memberPhone) customerId = (await findMember(memberPhone)).id;
    if (rewardMenuId && !customerId) throw new ApiError(400, 'Reward hanya untuk member.');

    const { rows: seq } = await db.query(`SELECT nextval('offline_order_seq') AS n`);
    const orderId = code('TRX', seq[0].n);
    const { rows } = await db.query(
      `INSERT INTO orders (id, channel, customer_id, rider_id, status, subtotal, completed_at)
       VALUES ($1, 'offline', $2, $3, 'selesai', $4, now()) RETURNING *`,
      [orderId, customerId, user.id, sum(lines)],
    );
    await saveItems(db, orderId, lines);
    const discount = rewardMenuId ? await applyReward(db, customerId, orderId, rewardMenuId, lines) : 0;

    const total = sum(lines) - discount;
    if (method === 'tunai' && (cashReceived ?? 0) < total) throw new ApiError(400, 'Uang yang diterima kurang.');
    await db.query(
      `INSERT INTO payments (order_id, method, amount, cash_received, verified_by, verified_at)
       VALUES ($1, $2, $3, $4, $5, now())`,
      [orderId, method, total, method === 'tunai' ? cashReceived ?? 0 : null, user.id],
    );
    await loyalty.addTransaction(db, rows[0]);
    return orderId;
  });
  return asTransaction(await load(id));
}

async function findMember(phone) {
  const { rows } = await query(
    `SELECT id, name, phone FROM users WHERE role = 'customer' AND phone = $1 AND active AND deleted_at IS NULL`,
    [phone],
  );
  if (!rows[0]) throw new ApiError(404, 'Nomor ini belum terdaftar sebagai member.');
  return rows[0];
}

async function getMember(phone) {
  const member = await findMember(phone);
  const { completed, rewards } = await loyalty.getLoyalty(member.id);
  return { phone: member.phone, name: member.name, completedTransactions: completed, rewardAvailable: rewards > 0 };
}

function qrisPayload(user, total) {
  if (!config.qrisStaticPayload) return `SIPALING-DEMO|${user.cart_id}|${total}`;
  return dynamicQris(config.qrisStaticPayload, total);
}

async function riderTransactions(user, { from, to, source }) {
  const { rows } = await query(
    `${ORDER_SQL} WHERE o.rider_id = $1 AND o.status = 'selesai'
        AND (o.completed_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $2 AND $3
        AND ($4::text IS NULL OR o.channel = $4)
      ORDER BY o.completed_at DESC`,
    [user.id, from, to, source ?? null],
  );
  return rows.map(asTransaction);
}

/* ---------- Chatbot konfirmasi pembayaran (UC-27) ---------- */

const METHODS = { 1: 'qris', qris: 'qris', 2: 'tunai', tunai: 'tunai', cash: 'tunai' };

/** Membalas chat WhatsApp customer. Pesan yang sama dari webhook ulang hanya diproses sekali. */
async function handleChat({ id: messageId, phone, text }) {
  const result = await tx(async (db) => {
    const logged = await db.query(
      `INSERT INTO whatsapp_logs (direction, phone, kind, content, wa_message_id)
       VALUES ('masuk', $1, 'chatbot', $2, $3) ON CONFLICT (wa_message_id) DO NOTHING`,
      [phone, text.slice(0, 1000), messageId],
    );
    if (!logged.rowCount) return null;

    const { rows } = await db.query(
      `SELECT o.* FROM orders o JOIN users u ON u.id = o.customer_id
        WHERE u.phone = $1 AND u.role = 'customer' AND u.deleted_at IS NULL AND o.channel = 'online' AND o.status = 'menunggu_bayar'
        FOR UPDATE OF o`,
      [phone],
    );
    const order = rows[0];
    if (!order) return { reply: 'Tidak ada pesanan yang menunggu pembayaran. Silakan pesan lewat aplikasi SiPaling NasPad.' };

    const total = rupiah(order.subtotal - order.discount);
    const method = METHODS[text.trim().toLowerCase()];
    if (!method) {
      return { order, reply: `Pesanan ${order.id}, total ${total}.\nBalas dengan angka metode pembayaran:\n1. QRIS\n2. Tunai` };
    }
    await recordPayment(db, order, method);
    return { order, paid: true, reply: `Pembayaran ${method.toUpperCase()} ${total} untuk ${order.id} dicatat. Rider akan memeriksanya.` };
  });
  if (!result) return;
  if (result.paid) await notify(await load(result.order.id));
  await whatsapp.sendText(phone, result.reply, result.order?.id);
}

module.exports = {
  createOrder, chooseItems, useReward, cancelOrder, acceptOrder, rejectOrder, choosePayment, verifyPayment, deliverOrder,
  completeOrder, expireOrders, getOrder, customerOrders, riderOrders, createOffline, getMember, qrisPayload,
  riderTransactions, handleChat, load,
};
