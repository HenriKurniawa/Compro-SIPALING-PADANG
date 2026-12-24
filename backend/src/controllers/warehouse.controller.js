const auth = require('../services/auth.service');
const warehouse = require('../services/warehouse.service');
const { loginBody, loginResponse } = require('./auth.controller');
const { z, text, optionalText, phone, newPassword, integer, date } = require('../utils/validate');

const roles = ['warehouse'];
const tag = 'Warehouse';
const price = integer('Harga', 0, 10_000_000);
const imageUrl = z.url({ protocol: /^https?$/, error: 'URL foto tidak valid.' }).nullable();
const cartId = z
  .string('ID gerobak wajib diisi.')
  .trim()
  .regex(/^[A-Za-z0-9-]{3,20}$/, 'ID gerobak hanya boleh huruf, angka, dan tanda hubung, mis. GRB-012.');
const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?=.*[a-z])[a-z0-9._-]{3,50}$/, 'Username minimal 3 karakter, berisi huruf kecil, angka, titik, atau garis.');

// Dashboard mengirim nama menu di `menu`; `menuId` juga diterima.
const stockItems = z
  .array(
    z
      .object({
        menu: z.string().trim().optional(),
        menuId: z.string().trim().optional(),
        qty: integer('Jumlah porsi', 1, 100_000),
        note: optionalText('Catatan'),
      })
      .refine((i) => i.menu || i.menuId, 'Menu wajib diisi.'),
    'Isi minimal satu menu.',
  )
  .min(1, 'Isi minimal satu menu.');

module.exports = [
  {
    method: 'post', path: '/warehouse/auth/login', tag, status: 200, body: loginBody, summary: 'Login Admin Warehouse (UC-03).',
    handler: async ({ body }) =>
      loginResponse(await auth.login({ ...body, identifier: body.identifier ?? body.username, role: 'warehouse' })),
  },
  {
    method: 'get', path: '/warehouse/menu', roles, tag, summary: 'Semua menu, termasuk yang nonaktif.',
    handler: () => warehouse.listMenu({ includeInactive: true }),
  },
  {
    method: 'post', path: '/warehouse/menu', roles, tag, status: 201, summary: 'Tambah menu (UC-08).',
    body: z.object({ name: text('Nama menu', { max: 80 }), price, imageUrl: imageUrl.default(null) }),
    handler: ({ body }) => warehouse.createMenu(body),
  },
  {
    method: 'patch', path: '/warehouse/menu/:id', roles, tag, summary: 'Ubah nama, harga, foto, atau aktif/nonaktifkan menu.',
    body: z.object({
      name: text('Nama menu', { max: 80 }).optional(), price: price.optional(), imageUrl: imageUrl.optional(),
      active: z.boolean('active harus true atau false.').optional(),
    }),
    handler: ({ params, body }) => warehouse.updateMenu(params.id, body),
  },
  {
    method: 'get', path: '/warehouse/inventory', roles, tag, summary: 'Sisa stok gudang per menu.',
    handler: ({ user }) => warehouse.inventory(user),
  },
  {
    method: 'get', path: '/warehouse/stock-in', roles, tag, summary: 'Riwayat stok masuk (UC-10).',
    handler: ({ user }) => warehouse.listStockIn(user),
  },
  {
    method: 'post', path: '/warehouse/stock-in', roles, tag, status: 201, summary: 'Catat stok masuk (UC-08).',
    body: z.object({
      date: date.optional(),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Jam harus berformat HH:mm.').optional(),
      items: stockItems,
    }),
    handler: ({ user, body }) => warehouse.addStockIn(user, body),
  },
  {
    method: 'delete', path: '/warehouse/stock-in/:id', roles, tag, summary: 'Hapus stok masuk yang salah input.',
    handler: ({ user, params }) => warehouse.deleteStockIn(user, params.id),
  },
  {
    method: 'get', path: '/warehouse/stock-out', roles, tag, summary: 'Riwayat alokasi ke rider (UC-10).',
    handler: ({ user }) => warehouse.listStockOut(user),
  },
  {
    method: 'post', path: '/warehouse/stock-out', roles, tag, status: 201,
    summary: 'Alokasi stok ke rider (UC-09). Ditolak bila melebihi stok gudang.',
    body: z.object({ date: date.optional(), riderId: text('Rider'), items: stockItems }),
    handler: ({ user, body }) => warehouse.addStockOut(user, body),
  },
  {
    method: 'delete', path: '/warehouse/stock-out/:id', roles, tag, summary: 'Batalkan alokasi yang belum dikonfirmasi rider.',
    handler: ({ user, params }) => warehouse.cancelStockOut(user, params.id),
  },
  {
    method: 'get', path: '/warehouse/riders', roles, tag, summary: 'Daftar rider binaan gudang.',
    handler: ({ user }) => warehouse.listRiders(user),
  },
  {
    method: 'post', path: '/warehouse/riders', roles, tag, status: 201, summary: 'Daftarkan rider (UC-12).',
    body: z.object({
      name: text('Nama', { min: 3, max: 100 }), phone, cartId, username: username.optional(), password: newPassword,
    }),
    handler: ({ user, body }) => warehouse.registerRider(user, body),
  },
  {
    method: 'patch', path: '/warehouse/riders/:id', roles, tag, summary: 'Ubah data, reset password, atau nonaktifkan rider.',
    body: z.object({
      name: text('Nama', { min: 3, max: 100 }).optional(), phone: phone.optional(), cartId: cartId.optional(),
      active: z.boolean('active harus true atau false.').optional(), password: newPassword.optional(),
    }),
    handler: ({ user, params, body }) => warehouse.updateRider(user, params.id, body),
  },
  {
    method: 'get', path: '/warehouse/riders/:id/stock', roles, tag, summary: 'Stok gerobak rider dan riwayat perubahannya.',
    handler: ({ user, params }) => warehouse.riderStockHistory(user, params.id),
  },
  {
    method: 'get', path: '/warehouse/reports', roles, tag, summary: 'Laporan setoran per rider per hari (UC-11).',
    query: z.object({ from: date.optional(), to: date.optional(), riderId: z.string().optional() }),
    handler: ({ user, query }) => warehouse.settlementReport(user, query),
  },
];
