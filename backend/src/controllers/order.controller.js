const orders = require('../services/order.service');
const { z, text, optionalText, coordinate, orderItems } = require('../utils/validate');

const type = z.enum(['pickup', 'antar'], 'Pilih Pick Up atau Antar.');
const requestFields = {
  cartId: text('Gerobak'),
  type,
  location: coordinate().nullish(),
  address: optionalText('Alamat'),
  note: optionalText('Catatan'),
};
const REASONS = ['Stok menu habis', 'Lokasi terlalu jauh', 'Sedang ramai pembeli', 'Lainnya'];
const tag = 'Pesanan';

module.exports = [
  {
    method: 'post', path: '/orders', roles: ['customer'], tag, status: 201,
    body: z.object({ ...requestFields, items: orderItems }),
    summary: 'Pesan dengan menu yang sudah dipilih (UC-25, UC-26). Urutan yang dipakai aplikasi saat ini.',
    handler: ({ user, body }) => orders.createOrder(user, body),
  },
  {
    method: 'post', path: '/orders/requests', roles: ['customer'], tag, status: 201, body: z.object(requestFields),
    summary: 'Urutan SDD: minta rider dulu, menu dipilih setelah rider menerima.',
    handler: ({ user, body }) => orders.createOrder(user, body),
  },
  {
    method: 'put', path: '/orders/:id/items', roles: ['customer'], tag, body: z.object({ items: orderItems }),
    summary: 'Urutan SDD: pilih menu setelah rider menerima (status menunggu_menu).',
    handler: ({ user, params, body }) => orders.chooseItems(params.id, user, body.items),
  },
  {
    method: 'get', path: '/orders/:id', roles: ['customer', 'rider'], tag, summary: 'Lacak pesanan (UC-28).',
    handler: ({ user, params }) => orders.getOrder(params.id, user),
  },
  {
    method: 'get', path: '/customers/me/orders', roles: ['customer'], tag, summary: 'Pesanan aktif atau riwayat (UC-29).',
    query: z.object({ active: z.enum(['true', 'false']).optional() }),
    handler: ({ user, query }) => orders.customerOrders(user, { active: query.active === 'true' }),
  },
  {
    method: 'post', path: '/orders/:id/cancel', roles: ['customer'], tag, summary: 'Batalkan sebelum dibayar.',
    handler: async ({ user, params }) => void (await orders.cancelOrder(params.id, user)),
  },
  {
    method: 'post', path: '/orders/:id/reward', roles: ['customer', 'rider'], tag, status: 200,
    body: z.object({ menuId: text('Menu gratis') }),
    summary: 'Pakai reward: satu porsi lauk yang dipilih, dan satu nasi bila ikut dipesan, menjadi gratis (UC-31).',
    handler: ({ user, params, body }) => orders.useReward(params.id, user, body.menuId),
  },
  {
    method: 'post', path: '/orders/:id/payment', roles: ['customer', 'rider'], tag, status: 200,
    body: z.object({ method: z.enum(['qris', 'tunai'], 'Pilih QRIS atau tunai.') }),
    summary: 'Catat metode pembayaran tanpa lewat chatbot WhatsApp.',
    handler: ({ user, params, body }) => orders.choosePayment(params.id, user, body.method),
  },
  {
    method: 'post', path: '/orders/:id/accept', roles: ['rider'], tag, status: 200, summary: 'Terima pesanan (UC-17).',
    handler: ({ user, params }) => orders.acceptOrder(params.id, user),
  },
  {
    method: 'post', path: '/orders/:id/reject', roles: ['rider'], tag, summary: 'Tolak pesanan dengan alasan (UC-17).',
    body: z.object({ reason: z.enum(REASONS, 'Pilih alasan penolakan.'), note: optionalText('Catatan') }),
    handler: async ({ user, params, body }) => void (await orders.rejectOrder(params.id, user, body)),
  },
  {
    method: 'post', path: '/orders/:id/verify-payment', roles: ['rider'], tag, status: 200, summary: 'Pembayaran sudah diterima (UC-20).',
    handler: ({ user, params }) => orders.verifyPayment(params.id, user),
  },
  {
    method: 'post', path: '/orders/:id/deliver', roles: ['rider'], tag, status: 200, summary: 'Mulai mengantar (UC-18).',
    handler: ({ user, params }) => orders.deliverOrder(params.id, user),
  },
  {
    method: 'post', path: '/orders/:id/complete', roles: ['rider'], tag, status: 200, summary: 'Pesanan diterima customer (UC-19).',
    handler: ({ user, params }) => orders.completeOrder(params.id, user),
  },
];
