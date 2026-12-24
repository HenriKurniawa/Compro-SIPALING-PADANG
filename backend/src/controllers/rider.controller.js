const orders = require('../services/order.service');
const tracking = require('../services/tracking.service');
const warehouse = require('../services/warehouse.service');
const realtime = require('../services/realtime');
const views = require('../models/user');
const { ApiError } = require('../utils/errors');
const { normalizePhone } = require('../utils/format');
const { z, text, phone, integer, date, coordinate, uniqueBy, orderItems } = require('../utils/validate');

const roles = ['rider'];
const tag = 'Rider';
const STATUSES = ['baru', 'menunggu_menu', 'menunggu_bayar', 'verifikasi', 'diproses', 'diantar', 'selesai', 'ditolak'];

const statusQuery = z.object({
  status: z
    .string()
    .default('baru,menunggu_menu,menunggu_bayar,verifikasi,diproses,diantar')
    .transform((v) => v.split(',').filter(Boolean))
    .pipe(z.array(z.enum(STATUSES, 'Status pesanan tidak dikenal.'))),
});

module.exports = [
  {
    method: 'patch', path: '/riders/me/status', roles, tag, body: z.object({ isWorking: z.boolean('isWorking wajib diisi.') }),
    summary: 'Mulai atau akhiri bekerja (UC-15).',
    handler: async ({ user, body }) => {
      await tracking.setWorking(user.id, body.isWorking);
      realtime.publishRider(body.isWorking ? 'rider:active' : 'rider:inactive', user, null);
      return views.rider(user, body.isWorking);
    },
  },
  {
    method: 'post', path: '/riders/me/location', roles, tag, body: coordinate(),
    summary: 'Kirim posisi GPS saat aplikasi berjalan di latar belakang. Saat aplikasi terbuka dipakai WebSocket.',
    handler: async ({ user, body }) => {
      if (!(await realtime.receivePosition(user, body))) throw new ApiError(409, 'Tekan Mulai Bekerja sebelum mengirim lokasi.');
    },
  },
  {
    method: 'get', path: '/riders/me/orders', roles, tag, query: statusQuery, summary: 'Daftar pesanan online.',
    handler: ({ user, query }) => orders.riderOrders(user, query.status),
  },
  {
    method: 'get', path: '/riders/me/menu', roles, tag, summary: 'Menu dan stok gerobak.',
    handler: ({ user }) => warehouse.riderMenu(user.id),
  },
  {
    method: 'get', path: '/members/:phone', roles, tag, summary: 'Cari member dari nomor HP (UC-34).',
    handler: ({ params }) => orders.getMember(normalizePhone(params.phone)),
  },
  {
    method: 'post', path: '/riders/me/qris', roles, tag, status: 200, body: z.object({ total: integer('Total', 1, 10_000_000) }),
    summary: 'Isi kode QRIS sesuai nominal.',
    handler: ({ user, body }) => ({ payload: orders.qrisPayload(user, body.total) }),
  },
  {
    method: 'post', path: '/riders/me/transactions', roles, tag, status: 201,
    body: z.object({
      items: orderItems,
      method: z.enum(['qris', 'tunai'], 'Pilih QRIS atau tunai.'),
      cashReceived: integer('Uang diterima', 0, 100_000_000).nullish(),
      memberPhone: phone.optional(),
      rewardMenuId: text('Menu gratis').optional(),
    }),
    summary: 'Pesanan offline (UC-16), bisa dikaitkan ke member dan memakai reward.',
    handler: ({ user, body }) => orders.createOffline(user, body),
  },
  {
    method: 'get', path: '/riders/me/transactions', roles, tag, summary: 'Riwayat dan setoran (UC-21, UC-22).',
    query: z.object({ from: date, to: date, source: z.enum(['online', 'offline'], 'Sumber tidak dikenal.').optional() }),
    handler: ({ user, query }) => {
      if (query.from > query.to) throw new ApiError(400, 'Tanggal awal harus sebelum tanggal akhir.');
      return orders.riderTransactions(user, query);
    },
  },
  {
    method: 'get', path: '/riders/me/allocations', roles, tag, summary: 'Kiriman stok dari gudang.',
    handler: ({ user }) => warehouse.riderAllocations(user.id),
  },
  {
    method: 'post', path: '/riders/me/allocations/:id/confirm', roles, tag, status: 200,
    summary: 'Konfirmasi kiriman, stok gerobak bertambah.',
    handler: ({ user, params }) => warehouse.confirmAllocation(user.id, params.id),
  },
  {
    method: 'put', path: '/riders/me/stock', roles, tag, summary: 'Perbarui sisa stok gerobak (UC-35).',
    body: z.object({
      stocks: z
        .array(z.object({ menuId: text('Menu'), stock: integer('Stok', 0, 100_000) }), 'Stok wajib diisi.')
        .min(1, 'Stok wajib diisi.')
        .refine(uniqueBy('menuId'), 'Menu yang sama tidak boleh ditulis dua kali.'),
    }),
    handler: ({ user, body }) => warehouse.updateRiderStock(user.id, body.stocks),
  },
  {
    method: 'get', path: '/riders/active', roles: ['korlap'], tag: 'Korlap',
    summary: 'Semua rider di wilayah Korlap beserta status dan posisi (UC-13, UC-14).',
    handler: ({ user }) => tracking.ridersForKorlap(user.branch_id),
  },
];
