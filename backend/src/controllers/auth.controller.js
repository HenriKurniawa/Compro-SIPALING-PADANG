const auth = require('../services/auth.service');
const loyalty = require('../services/loyalty.service');
const tracking = require('../services/tracking.service');
const push = require('../services/push.service');
const realtime = require('../services/realtime');
const { query, tx } = require('../config/db');
const { ACTIVE } = require('../models/order');
const views = require('../models/user');
const { ApiError } = require('../utils/errors');
const { z, text, phone, newPassword, password } = require('../utils/validate');

/** Data akun sesuai bentuk yang dipakai aplikasi masing-masing role. */
async function profile(user) {
  if (user.role === 'rider') return views.rider(user, await tracking.isWorking(user.id));
  return { customer: views.customer, korlap: views.korlap, warehouse: views.warehouseAdmin }[user.role](user);
}

/** Aplikasi Customer membaca `customer`, Rider membaca `rider`, lainnya membaca `user`. */
async function loginResponse({ token, user }) {
  const data = await profile(user);
  return { token, role: user.role, user: data, ...(['customer', 'rider'].includes(user.role) ? { [user.role]: data } : {}) };
}

const loginBody = z
  .object({
    identifier: z.string().max(200, 'Email atau nomor terlalu panjang.').optional(),
    username: z.string().max(200, 'Username terlalu panjang.').optional(),
    password,
    role: z.enum(['customer', 'rider', 'warehouse', 'korlap'], 'Role tidak dikenal.').optional(),
  })
  .refine((b) => (b.identifier ?? b.username)?.trim(), 'Email, nomor HP, atau username wajib diisi.');

const otpCode = z.string('Kode OTP wajib diisi.').regex(/^\d{6}$/, 'Kode OTP harus 6 angka.');
const passwordBody = z.object({ oldPassword: password, newPassword });

/** Akun dihapus: data pribadi dikosongkan, catatan transaksi tetap ada untuk laporan (UU PDP). */
async function deleteAccount(user) {
  await tx(async (db) => {
    const { rowCount } = await db.query('SELECT 1 FROM orders WHERE customer_id = $1 AND status = ANY($2) LIMIT 1', [
      user.id, ACTIVE,
    ]);
    if (rowCount) throw new ApiError(409, 'Selesaikan atau batalkan pesanan aktif dulu sebelum menghapus akun.');
    await db.query(
      `UPDATE users SET name = 'Akun dihapus', phone = NULL, email = NULL, username = NULL, password_hash = '',
              deleted_at = now(), token_version = token_version + 1 WHERE id = $1`,
      [user.id],
    );
    await db.query('UPDATE orders SET address = NULL, note = NULL, lat = NULL, lng = NULL WHERE customer_id = $1', [user.id]);
    await db.query('DELETE FROM whatsapp_logs WHERE phone = $1', [user.phone]);
    await db.query('DELETE FROM otp_codes WHERE phone = $1', [user.phone]);
  });
  await push.forgetUser(user.id);
  realtime.closeUser(user.id);
}

module.exports = [
  {
    method: 'post', path: '/auth/login', tag: 'Akun', status: 200, body: loginBody,
    summary: 'Login semua role (UC-03). Tanpa role, sistem menentukan role dari akun.',
    handler: async ({ body }) =>
      loginResponse(await auth.login({ ...body, identifier: body.identifier ?? body.username })),
  },
  {
    method: 'get', path: '/auth/me', roles: [], tag: 'Akun',
    summary: 'Akun yang sedang login. Dipakai dashboard/aplikasi setelah login dari landing page.',
    handler: async ({ user }) => ({ role: user.role, user: await profile(user) }),
  },
  {
    method: 'post', path: '/auth/logout', roles: [], tag: 'Akun',
    summary: 'Logout (UC-04). Untuk rider sekaligus mengakhiri kerja.',
    handler: async ({ user, session }) => {
      await auth.logout(session);
      if (user.role === 'rider') {
        await tracking.setWorking(user.id, false);
        realtime.publishRider('rider:inactive', user, null);
      }
      realtime.closeUser(user.id);
    },
  },
  {
    method: 'post', path: '/auth/register/request-otp', tag: 'Akun',
    body: z.object({ name: text('Nama', { min: 3, max: 100 }), phone }),
    summary: 'Daftar customer: kirim OTP ke WhatsApp (UC-01).',
    handler: ({ body }) => auth.requestOtp(body),
  },
  {
    method: 'post', path: '/auth/register/verify-otp', tag: 'Akun', status: 200,
    body: z.object({ phone, code: otpCode }),
    summary: 'Verifikasi OTP (UC-02).',
    handler: ({ body }) => auth.verifyOtp(body),
  },
  {
    method: 'post', path: '/auth/register/complete', tag: 'Akun', status: 201,
    body: z.object({ registrationToken: z.string('Pendaftaran tidak valid.'), password: newPassword }),
    summary: 'Buat password dan aktifkan akun customer.',
    handler: async ({ body }) => loginResponse(await auth.completeRegistration(body)),
  },
  {
    method: 'post', path: '/auth/password/request-otp', tag: 'Akun', body: z.object({ phone }),
    summary: 'Lupa password customer: kirim OTP ke WhatsApp. Rider meminta reset ke Admin Warehouse.',
    handler: ({ body }) => auth.requestPasswordReset(body),
  },
  {
    method: 'post', path: '/auth/password/verify-otp', tag: 'Akun', body: z.object({ phone, code: otpCode }),
    summary: 'Verifikasi OTP lupa password.',
    handler: ({ body }) => auth.verifyPasswordReset(body),
  },
  {
    method: 'post', path: '/auth/password/complete', tag: 'Akun',
    body: z.object({ resetToken: z.string('Permintaan tidak valid.'), password: newPassword }),
    summary: 'Simpan password baru. Semua perangkat lain keluar.',
    handler: async ({ body }) => {
      const result = await auth.completePasswordReset(body);
      realtime.closeUser(result.user.id);
      return loginResponse(result);
    },
  },
  {
    method: 'post', path: '/users/me/push-token', roles: [], tag: 'Akun',
    body: z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[[\w-]{10,200}\]$/, 'Token notifikasi tidak valid.') }),
    summary: 'Daftarkan HP ini untuk menerima notifikasi.',
    handler: async ({ user, session, body }) => {
      await push.register(user, session, body.token);
    },
  },
  {
    method: 'post', path: '/users/me/password', roles: [], tag: 'Akun', body: passwordBody,
    summary: 'Ubah password, semua role (UC-05).',
    handler: ({ user, session, body }) => auth.changePassword(user, session, body),
  },
  {
    method: 'post', path: '/customers/me/password', roles: ['customer'], tag: 'Customer', body: passwordBody,
    summary: 'Ubah password customer (UC-05).',
    handler: ({ user, session, body }) => auth.changePassword(user, session, body),
  },
  {
    method: 'patch', path: '/customers/me', roles: ['customer'], tag: 'Customer',
    body: z.object({ name: text('Nama', { min: 3, max: 100 }) }),
    summary: 'Ubah nama customer (UC-05).',
    handler: async ({ user, body }) => {
      const { rows } = await query('UPDATE users SET name = $2 WHERE id = $1 RETURNING *', [user.id, body.name]);
      return views.customer(rows[0]);
    },
  },
  {
    method: 'delete', path: '/customers/me', roles: ['customer'], tag: 'Customer', body: z.object({ password }),
    summary: 'Hapus akun (UC-06).',
    handler: async ({ user, body }) => {
      await auth.assertPassword(user, body.password);
      await deleteAccount(user);
    },
  },
  {
    method: 'get', path: '/customers/me/loyalty', roles: ['customer'], tag: 'Customer',
    summary: 'Progres loyalitas (UC-30).',
    handler: async ({ user }) => {
      const { points, target, rewards } = await loyalty.getLoyalty(user.id);
      return { points, target, rewards };
    },
  },
];

module.exports.loginBody = loginBody;
module.exports.loginResponse = loginResponse;
