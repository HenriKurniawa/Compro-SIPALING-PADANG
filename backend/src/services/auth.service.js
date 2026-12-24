const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { query, tx } = require('../config/db');
const kv = require('../config/kv');
const { ApiError } = require('../utils/errors');
const { normalizePhone, code } = require('../utils/format');
const whatsapp = require('./whatsapp.service');

const OTP_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const DUMMY_HASH = bcrypt.hashSync('akun-tidak-ada', 10);

const hashPassword = (password) => bcrypt.hash(password, 10);
const hashOtp = (phone, otp) => crypto.createHmac('sha256', config.jwtSecret).update(`${phone}:${otp}`).digest('hex');

const USER_SQL = `SELECT u.*, b.name AS branch FROM users u LEFT JOIN branches b ON b.id = u.branch_id`;

const issueToken = (user) =>
  jwt.sign({ role: user.role, tv: user.token_version }, config.jwtSecret, {
    subject: user.id,
    jwtid: crypto.randomUUID(),
    expiresIn: config.jwtExpiresIn,
  });

/** Memeriksa JWT dan mengembalikan akun yang masih aktif. */
async function authenticate(token) {
  const expired = new ApiError(401, 'Sesi berakhir. Silakan masuk lagi.');
  let session;
  try {
    session = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw expired;
  }
  if (session.purpose || !session.jti) throw expired;

  const override = await kv.get(`session:${session.jti}`); // 'revoked' atau versi token yang baru
  const { rows } = await query(`${USER_SQL} WHERE u.id = $1 AND u.active AND u.deleted_at IS NULL`, [session.sub]);
  const user = rows[0];
  if (!user || override === 'revoked') throw expired;
  if (user.token_version !== session.tv && String(user.token_version) !== override) throw expired;
  return { user, session };
}

const setSession = (session, value) =>
  kv.set(`session:${session.jti}`, value, Math.max(1, session.exp - Math.floor(Date.now() / 1000)));

/**
 * identifier = email, nomor HP, atau username.
 * Tanpa role (login dari landing page), role ditentukan dari akun yang cocok.
 */
async function login({ identifier, password, role = null }) {
  let key = identifier.trim().toLowerCase();
  let column = 'lower(u.username)';
  if (key.includes('@')) column = 'lower(u.email)';
  else if (/^[+\d][\d\s-]*$/.test(key)) {
    column = 'u.phone';
    key = normalizePhone(key);
  }

  const limitKey = `login:${key}`;
  if ((await kv.incr(limitKey, 15 * 60)) > 10) {
    throw new ApiError(429, 'Terlalu banyak percobaan masuk. Coba lagi 15 menit lagi.');
  }

  const { rows } = await query(
    `${USER_SQL} WHERE ${column} = $1 AND ($2::text IS NULL OR u.role = $2) AND u.active AND u.deleted_at IS NULL
      ORDER BY u.role`,
    [key, role],
  );
  let user = null;
  // Satu nomor HP bisa punya akun customer dan rider, jadi password dicocokkan ke setiap akun.
  for (const candidate of rows.length ? rows : [{ password_hash: DUMMY_HASH }]) {
    if ((await bcrypt.compare(password, candidate.password_hash)) && candidate.id) {
      user = candidate;
      break;
    }
  }
  if (!user) throw new ApiError(401, 'Email/nomor/username atau password salah.');

  await kv.del(limitKey);
  return { token: issueToken(user), user };
}

const logout = (session) => setSession(session, 'revoked');

async function requestOtp({ name, phone }) {
  const { rowCount } = await query(
    `SELECT 1 FROM users WHERE role = 'customer' AND phone = $1 AND deleted_at IS NULL`,
    [phone],
  );
  if (rowCount) throw new ApiError(409, 'Nomor ini sudah terdaftar. Silakan masuk lewat aplikasi.');

  if ((await kv.incr(`otp:minute:${phone}`, 60)) > 1) {
    throw new ApiError(429, 'Tunggu 1 menit sebelum meminta kode lagi.');
  }
  if ((await kv.incr(`otp:hour:${phone}`, 3600)) > 5) {
    throw new ApiError(429, 'Terlalu banyak permintaan kode. Coba lagi 1 jam lagi.');
  }
  if ((await kv.incr('otp:hour:all', 3600)) > config.otpHourlyLimit) {
    throw new ApiError(429, 'Pendaftaran sedang ramai. Coba lagi beberapa saat lagi.');
  }

  const otp = config.demoMode ? '123456' : String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await query(
    `INSERT INTO otp_codes (phone, name, code_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(mins => $4))
     ON CONFLICT (phone) DO UPDATE
       SET name = EXCLUDED.name, code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0`,
    [phone, name, hashOtp(phone, otp), OTP_MINUTES],
  );
  try {
    await whatsapp.sendOtp(phone, otp);
  } catch (err) {
    console.error('Gagal mengirim OTP:', err.message);
    await kv.del(`otp:minute:${phone}`);
    throw new ApiError(502, 'Kode OTP gagal dikirim. Coba lagi sebentar lagi.');
  }
}

async function verifyOtp({ phone, code: otp }) {
  // Hitungan percobaan dinaikkan lebih dulu supaya tebakan paralel tetap dibatasi.
  const { rows } = await query(
    `UPDATE otp_codes SET attempts = attempts + 1
      WHERE phone = $1 AND expires_at > now() AND attempts < $2 RETURNING name, code_hash`,
    [phone, OTP_MAX_ATTEMPTS],
  );
  if (!rows[0]) throw new ApiError(400, 'Kode OTP sudah kedaluwarsa. Minta kode baru.');
  if (rows[0].code_hash !== hashOtp(phone, otp)) throw new ApiError(400, 'Kode OTP salah.');

  await query('DELETE FROM otp_codes WHERE phone = $1', [phone]);
  const registrationToken = jwt.sign({ purpose: 'register', phone, name: rows[0].name }, config.jwtSecret, {
    expiresIn: '15m',
  });
  return { registrationToken };
}

async function completeRegistration({ registrationToken, password }) {
  let data;
  try {
    data = jwt.verify(registrationToken, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    data = {};
  }
  if (data.purpose !== 'register') throw new ApiError(400, 'Pendaftaran kedaluwarsa. Ulangi dari awal.');
  const user = await createUser({ role: 'customer', name: data.name, phone: data.phone, password });
  return { token: issueToken(user), user };
}

const ID_PREFIX = { customer: 'CUS', rider: 'RDR', warehouse: 'ADM', korlap: 'KRL' };

async function createUser({ role, name, phone = null, email = null, username = null, password, branchId = null, cartId = null }) {
  const passwordHash = await hashPassword(password);
  return tx(async (db) => {
    const { rows: seq } = await db.query('SELECT nextval($1::regclass) AS n', [`${role}_seq`]);
    const { rows } = await db.query(
      `INSERT INTO users (id, role, name, phone, email, username, password_hash, branch_id, cart_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, upper($9)) RETURNING *`,
      [code(ID_PREFIX[role], seq[0].n), role, name, phone, email, username, passwordHash, branchId, cartId],
    );
    if (role === 'customer') await db.query('INSERT INTO loyalty_accounts (customer_id) VALUES ($1)', [rows[0].id]);
    return rows[0];
  });
}

async function assertPassword(user, password) {
  if (!(await bcrypt.compare(password, user.password_hash))) throw new ApiError(400, 'Password salah.');
}

/** Sesi di perangkat lain otomatis keluar, sesi yang sedang dipakai tetap jalan. */
async function changePassword(user, session, { oldPassword, newPassword }) {
  if (!(await bcrypt.compare(oldPassword, user.password_hash))) throw new ApiError(400, 'Password lama salah.');
  const { rows } = await query(
    'UPDATE users SET password_hash = $2, token_version = token_version + 1 WHERE id = $1 RETURNING token_version',
    [user.id, await hashPassword(newPassword)],
  );
  await setSession(session, String(rows[0].token_version));
}

module.exports = {
  authenticate, login, logout, requestOtp, verifyOtp, completeRegistration, createUser, hashPassword, assertPassword,
  changePassword,
};
