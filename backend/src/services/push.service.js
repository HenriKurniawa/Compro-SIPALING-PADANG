const config = require('../config');
const { query } = require('../config/db');

/** Menyimpan alamat notifikasi HP milik sesi login ini. */
const register = (user, session, token) =>
  query(
    `INSERT INTO push_tokens (token, user_id, session_id) VALUES ($1, $2, $3)
     ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, session_id = EXCLUDED.session_id`,
    [token, user.id, session.jti],
  );

const forgetSession = (session) => query('DELETE FROM push_tokens WHERE session_id = $1', [session.jti]);

/** Dipanggil saat semua sesi akun berakhir. keepSession = sesi yang tetap jalan. */
const forgetUser = (userId, keepSession = null) =>
  query('DELETE FROM push_tokens WHERE user_id = $1 AND session_id IS DISTINCT FROM $2', [userId, keepSession]);

/** Mengirim notifikasi ke semua HP milik user. Kegagalan tidak boleh menghentikan pesanan. */
async function sendToUser(userId, title, body, data = {}) {
  try {
    const { rows } = await query('SELECT token FROM push_tokens WHERE user_id = $1 LIMIT 20', [userId]);
    if (!rows.length) return;
    const res = await fetch(config.push.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.push.accessToken ? { Authorization: `Bearer ${config.push.accessToken}` } : {}),
      },
      body: JSON.stringify(
        rows.map(({ token }) => ({ to: token, title, body, data, sound: 'default', priority: 'high', channelId: 'pesanan' })),
      ),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Expo Push ${res.status}`);
    const { data: tickets = [] } = await res.json();
    // Aplikasi sudah dihapus dari HP: alamatnya dibuang.
    const gone = rows.filter((_, i) => tickets[i]?.details?.error === 'DeviceNotRegistered').map((r) => r.token);
    if (gone.length) await query('DELETE FROM push_tokens WHERE token = ANY($1)', [gone]);
  } catch (err) {
    console.error('Gagal mengirim notifikasi:', err.message);
  }
}

module.exports = { register, forgetSession, forgetUser, sendToUser };
