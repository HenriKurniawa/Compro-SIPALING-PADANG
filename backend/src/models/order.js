// Membaca pesanan dari database dan menyesuaikan bentuk JSON-nya dengan aplikasi yang meminta.

const ORDER_SQL = `
  SELECT o.*, c.name AS customer_name, c.phone AS customer_phone,
         r.name AS rider_name, r.phone AS rider_phone, r.cart_id, p.method, p.cash_received,
         (SELECT coalesce(json_agg(json_build_object('menuId', i.menu_id, 'name', i.name, 'qty', i.qty, 'price', i.price)
                                   ORDER BY m.sort_order, i.name), '[]')
            FROM order_items i JOIN menu_items m ON m.id = i.menu_id WHERE i.order_id = o.id) AS items
    FROM orders o
    JOIN users r ON r.id = o.rider_id
    LEFT JOIN users c ON c.id = o.customer_id
    LEFT JOIN payments p ON p.order_id = o.id`;

const ACTIVE = ['menunggu_rider', 'menunggu_menu', 'menunggu_bayar', 'verifikasi', 'diproses', 'diantar'];

const omitEmpty = (object) => Object.fromEntries(Object.entries(object).filter(([, v]) => v !== null && v !== undefined));

const location = (row) => (row.lat === null ? null : { lat: row.lat, lng: row.lng });

const reward = (row) => (row.reward_menu_id ? { reward: { menuId: row.reward_menu_id, discount: row.discount } } : {});

/** Aplikasi Customer hanya mengenal "ditolak" untuk pesanan yang berhenti di tengah jalan. */
function forCustomer(row, { cartLocation = null, whatsappUrl = null } = {}) {
  const stopped = { dibatalkan: 'Pesanan dibatalkan', kedaluwarsa: 'Waktu pesanan habis' }[row.status];
  return omitEmpty({
    id: row.id,
    cartId: row.cart_id,
    riderName: row.rider_name,
    riderPhone: row.rider_phone,
    type: row.type,
    status: stopped ? 'ditolak' : row.status,
    items: row.items,
    total: row.total,
    createdAt: row.created_at,
    address: row.address,
    note: row.note,
    location: location(row),
    cartLocation,
    rejectReason: row.reject_reason ?? stopped,
    whatsappUrl,
    paymentMethod: row.method,
    ...reward(row),
  });
}

function forRider(row) {
  return omitEmpty({
    id: row.id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone ?? '',
    type: row.type,
    status: row.status === 'menunggu_rider' ? 'baru' : row.status,
    createdAt: row.created_at,
    distanceKm: row.distance_km ?? 0,
    address: row.address,
    note: row.note,
    location: location(row),
    paymentMethod: row.method,
    items: row.items,
    total: row.total,
    ...reward(row),
  });
}

/** Transaksi selesai untuk riwayat dan setoran Rider. */
function asTransaction(row) {
  return omitEmpty({
    id: row.id,
    source: row.channel,
    method: row.method,
    orderType: row.type,
    items: row.items.map(({ name, qty }) => ({ name, qty })),
    total: row.total,
    createdAt: row.completed_at,
    cashReceived: row.cash_received,
    change: row.cash_received === null ? null : row.cash_received - row.total,
    memberName: row.channel === 'offline' ? row.customer_name : null,
    ...reward(row),
  });
}

module.exports = { ORDER_SQL, ACTIVE, forCustomer, forRider, asTransaction };
