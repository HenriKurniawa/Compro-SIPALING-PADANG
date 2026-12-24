const config = require('../config');
const { query } = require('../config/db');
const kv = require('../config/kv');
const { ApiError } = require('../utils/errors');
const { distanceKm, round2 } = require('../utils/format');

const POSITION_TTL = 12 * 3600;
const key = (riderId) => `position:${riderId}`;

async function isWorking(riderId) {
  const { rowCount } = await query('SELECT 1 FROM rider_shifts WHERE rider_id = $1 AND ended_at IS NULL', [riderId]);
  return rowCount > 0;
}

async function setWorking(riderId, working) {
  if (working) {
    await query('INSERT INTO rider_shifts (rider_id) VALUES ($1) ON CONFLICT DO NOTHING', [riderId]);
  } else {
    await query('UPDATE rider_shifts SET ended_at = now() WHERE rider_id = $1 AND ended_at IS NULL', [riderId]);
    await kv.del(key(riderId)); // posisi hanya disimpan selama rider bekerja
  }
}

/** Menyimpan posisi terakhir. Mengembalikan false bila rider belum mulai bekerja. */
async function savePosition(riderId, { lat, lng }) {
  if (!(await isWorking(riderId))) return false;
  await kv.set(key(riderId), JSON.stringify({ lat, lng, at: new Date().toISOString() }), POSITION_TTL);
  return true;
}

/** Map riderId -> { lat, lng, at, fresh }. fresh = false bila GPS sudah lama tidak mengirim. */
async function getPositions(riderIds) {
  const values = await kv.mget(riderIds.map(key));
  const result = new Map();
  values.forEach((value, i) => {
    if (!value) return;
    const position = JSON.parse(value);
    const fresh = Date.now() - Date.parse(position.at) <= config.gpsStaleSeconds * 1000;
    result.set(riderIds[i], { ...position, fresh });
  });
  return result;
}

/** Posisi rider yang bekerja dan GPS-nya masih mengirim, selain itu null. */
async function activePosition(riderId) {
  const position = (await getPositions([riderId])).get(riderId);
  return position?.fresh && (await isWorking(riderId)) ? { lat: position.lat, lng: position.lng } : null;
}

async function nearbyCarts(point, { showPhone }) {
  const { rows: riders } = await query(
    `SELECT u.id, u.cart_id, u.name, u.phone FROM users u
       JOIN rider_shifts s ON s.rider_id = u.id AND s.ended_at IS NULL
      WHERE u.role = 'rider' AND u.active AND u.deleted_at IS NULL`,
  );
  const positions = await getPositions(riders.map((r) => r.id));
  const near = riders
    .filter((r) => positions.get(r.id)?.fresh)
    .map((r) => ({ ...r, position: positions.get(r.id), distance: distanceKm(point, positions.get(r.id)) }))
    .filter((r) => r.distance <= config.radiusKm)
    .sort((a, b) => a.distance - b.distance);
  if (!near.length) return [];

  const { rows: stock } = await query(
    `SELECT s.rider_id, m.id, m.name, s.stock FROM rider_stock s JOIN menu_items m ON m.id = s.menu_id
      WHERE m.active AND s.rider_id = ANY($1) ORDER BY m.sort_order, m.name`,
    [near.map((r) => r.id)],
  );
  return near.map((r) => ({
    id: r.cart_id,
    riderName: r.name,
    riderPhone: showPhone ? r.phone : '',
    location: { lat: r.position.lat, lng: r.position.lng },
    distanceKm: round2(r.distance),
    stock: stock.filter((s) => s.rider_id === r.id).map((s) => ({ menuId: s.id, name: s.name, stock: s.stock })),
  }));
}

/** Semua rider di wilayah Korlap beserta status dan posisi terakhirnya (UC-13, UC-14). */
async function ridersForKorlap(branchId) {
  const { rows } = await query(
    `SELECT u.id, u.name, u.cart_id, u.phone, b.name AS branch, s.started_at, s.ended_at
       FROM users u JOIN branches b ON b.id = u.branch_id
       LEFT JOIN LATERAL (SELECT * FROM rider_shifts WHERE rider_id = u.id ORDER BY started_at DESC LIMIT 1) s ON true
      WHERE u.role = 'rider' AND u.active AND u.deleted_at IS NULL AND u.branch_id = $1
      ORDER BY u.name`,
    [branchId],
  );
  const positions = await getPositions(rows.map((r) => r.id));
  return rows.map((r) => {
    const working = Boolean(r.started_at && !r.ended_at);
    const position = working ? positions.get(r.id) : undefined;
    return {
      id: r.id,
      name: r.name,
      cartId: r.cart_id,
      phone: r.phone,
      status: position?.fresh ? 'active' : 'inactive',
      lastLocationLabel: position ? `${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}` : null,
      position: position ? { lat: position.lat, lng: position.lng } : null,
      lastUpdateAt: position?.at ?? null,
      shiftStartedAt: working ? r.started_at : null,
      shiftEndedAt: working ? null : r.ended_at,
      warehouse: r.branch,
    };
  });
}

async function findCart(cartId) {
  const { rows } = await query(
    `SELECT * FROM users WHERE role = 'rider' AND active AND deleted_at IS NULL AND upper(cart_id) = upper($1)`,
    [cartId],
  );
  if (!rows[0]) throw new ApiError(404, 'Gerobak tidak ditemukan.');
  return rows[0];
}

module.exports = {
  isWorking, setWorking, savePosition, getPositions, activePosition, nearbyCarts, ridersForKorlap, findCart,
};
