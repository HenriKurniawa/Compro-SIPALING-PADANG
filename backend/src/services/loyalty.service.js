const { query } = require('../config/db');
const { ApiError } = require('../utils/errors');

const TARGET = 10; // 10 transaksi selesai = 1 reward (SDD M08)

async function getLoyalty(customerId) {
  const { rows } = await query('SELECT * FROM loyalty_accounts WHERE customer_id = $1', [customerId]);
  const { completed_count: completed = 0, rewards_used: used = 0 } = rows[0] ?? {};
  return { points: completed % TARGET, target: TARGET, rewards: Math.floor(completed / TARGET) - used, completed };
}

/** Dipanggil di dalam transaksi yang menandai pesanan selesai. */
async function addTransaction(db, order) {
  if (!order.customer_id) return;
  await db.query(`INSERT INTO loyalty_ledger (customer_id, order_id, type) VALUES ($1, $2, 'transaksi')`, [
    order.customer_id,
    order.id,
  ]);
  await db.query('UPDATE loyalty_accounts SET completed_count = completed_count + 1 WHERE customer_id = $1', [
    order.customer_id,
  ]);
}

async function takeReward(db, customerId, orderId) {
  const { rowCount } = await db.query(
    `UPDATE loyalty_accounts SET rewards_used = rewards_used + 1
      WHERE customer_id = $1 AND (rewards_used + 1) * $2 <= completed_count`,
    [customerId, TARGET],
  );
  if (!rowCount) throw new ApiError(409, 'Belum ada reward yang bisa dipakai.');
  await db.query(`INSERT INTO loyalty_ledger (customer_id, order_id, type) VALUES ($1, $2, 'reward_dipakai')`, [
    customerId,
    orderId,
  ]);
}

/** Pesanan ditolak, dibatalkan, atau kedaluwarsa: reward dikembalikan ke customer. */
async function returnReward(db, order) {
  if (!order.reward_menu_id) return;
  await db.query(`INSERT INTO loyalty_ledger (customer_id, order_id, type) VALUES ($1, $2, 'reward_dikembalikan')`, [
    order.customer_id,
    order.id,
  ]);
  await db.query('UPDATE loyalty_accounts SET rewards_used = rewards_used - 1 WHERE customer_id = $1', [
    order.customer_id,
  ]);
}

module.exports = { TARGET, getLoyalty, addTransaction, takeReward, returnReward };
