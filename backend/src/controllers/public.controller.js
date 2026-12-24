const jwt = require('jsonwebtoken');
const config = require('../config');
const { query } = require('../config/db');
const orders = require('../services/order.service');
const tracking = require('../services/tracking.service');
const warehouse = require('../services/warehouse.service');
const whatsapp = require('../services/whatsapp.service');
const { ApiError } = require('../utils/errors');
const { rupiah } = require('../utils/format');
const { z, coordinate } = require('../utils/validate');

const publicMenu = async () => (await warehouse.listMenu()).map(({ active, ...menu }) => menu);

const endpoints = [
  {
    method: 'get', path: '/health', tag: 'Publik', summary: 'Status server dan database.',
    handler: async () => {
      await query('SELECT 1');
      return { success: true, status: 'ok', service: 'sipaling-backend', timestamp: new Date().toISOString() };
    },
  },
  { method: 'get', path: '/public/menu', tag: 'Publik', summary: 'Menu untuk landing page (UC-23).', handler: publicMenu },
  {
    method: 'get', path: '/public/carts/:id', tag: 'Publik', summary: 'Info gerobak dari tag NFC/QR (UC-32).',
    handler: async ({ params }) => {
      const rider = await tracking.findCart(params.id);
      return { id: rider.cart_id, riderName: rider.name };
    },
  },
  {
    method: 'get', path: '/carts/nearby', roles: 'optional', tag: 'Customer', query: coordinate(true),
    summary: 'Gerobak aktif dalam radius 1,5 km (UC-24). Nomor rider hanya untuk yang sudah login.',
    handler: ({ query: point, user }) => tracking.nearbyCarts(point, { showPhone: Boolean(user) }),
  },
  {
    method: 'get', path: '/carts/:cartId/menu', tag: 'Customer', summary: 'Menu dan stok satu gerobak.',
    handler: async ({ params }) => warehouse.riderMenu((await tracking.findCart(params.cartId)).id),
  },
  {
    method: 'get', path: '/webhooks/whatsapp', tag: 'WhatsApp', summary: 'Verifikasi webhook oleh Meta.',
    query: z.looseObject({}),
    handler: ({ query: q, res }) => {
      if (!config.whatsapp.verifyToken || q['hub.verify_token'] !== config.whatsapp.verifyToken) {
        throw new ApiError(403, 'Verify token salah.');
      }
      res.type('text/plain').send(String(q['hub.challenge'] ?? ''));
    },
  },
  {
    method: 'post', path: '/webhooks/whatsapp', tag: 'WhatsApp', status: 200,
    summary: 'Pesan masuk WhatsApp untuk chatbot pembayaran (UC-27). Tanda tangan Meta diperiksa.',
    handler: async ({ req }) => {
      if (!whatsapp.validSignature(req.rawBody, req.get('x-hub-signature-256'))) {
        throw new ApiError(401, 'Tanda tangan webhook tidak valid.');
      }
      for (const message of whatsapp.parseInbound(req.body)) await orders.handleChat(message);
      return { success: true };
    },
  },
];

/* ---------- Khusus DEMO_MODE: halaman pengganti chatbot WhatsApp ---------- */

function demoOrderId(token) {
  try {
    const data = jwt.verify(token ?? '', config.jwtSecret, { algorithms: ['HS256'] });
    if (data.purpose === 'demo-payment') return data.order;
  } catch {
    // jatuh ke error di bawah
  }
  throw new ApiError(400, 'Tautan pembayaran sudah tidak berlaku.');
}

const page = (body) => `<!doctype html><html lang="id"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Simulasi WhatsApp</title>
<style>body{font-family:system-ui,sans-serif;background:#fff8ec;color:#572019;max-width:26rem;margin:3rem auto;padding:0 1rem;line-height:1.5}
button{display:block;width:100%;min-height:3rem;margin:.75rem 0;border:0;border-radius:.75rem;background:#f47716;color:#3d110d;font:700 1rem system-ui}</style>
<h1>Simulasi chat WhatsApp</h1>${body}</html>`;

if (config.demoMode) {
  endpoints.push(
    {
      method: 'get', path: '/demo/whatsapp', tag: 'Demo', query: z.object({ token: z.string('Tautan tidak valid.') }),
      summary: 'Halaman simulasi konfirmasi pembayaran.',
      handler: async ({ query: q, res }) => {
        const order = await orders.load(demoOrderId(q.token));
        res.send(page(order.status === 'menunggu_bayar'
          ? `<p>Pesanan ${order.id}, total <b>${rupiah(order.total)}</b>. Pilih metode pembayaran:</p>
             <form method="post"><button name="method" value="qris">QRIS</button><button name="method" value="tunai">Tunai</button></form>`
          : `<p>Pesanan ${order.id} tidak sedang menunggu pembayaran. Kembali ke aplikasi untuk melihat statusnya.</p>`));
      },
    },
    {
      method: 'post', path: '/demo/whatsapp', tag: 'Demo', query: z.object({ token: z.string('Tautan tidak valid.') }),
      body: z.object({ method: z.enum(['qris', 'tunai'], 'Pilih QRIS atau tunai.') }), summary: 'Kirim pilihan pembayaran simulasi.',
      handler: async ({ query: q, body, res }) => {
        const order = await orders.load(demoOrderId(q.token));
        await orders.choosePayment(order.id, { id: order.customer_id, role: 'customer' }, body.method);
        res.send(page('<p>Konfirmasi terkirim. Kembali ke aplikasi, rider akan memeriksa pembayaranmu.</p>'));
      },
    },
  );
}

module.exports = endpoints;
