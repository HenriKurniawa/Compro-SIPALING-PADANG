const http = require('node:http');
const app = require('./app');
const config = require('./config');
const { pool } = require('./config/db');
const kv = require('./config/kv');
const orders = require('./services/order.service');
const realtime = require('./services/realtime');

const server = http.createServer(app);
const closeSockets = realtime.attach(server);

const expiryTimer = setInterval(
  () => orders.expireOrders().catch((err) => console.error('Gagal menutup pesanan kedaluwarsa:', err.message)),
  30_000,
);

server.listen(config.port, '0.0.0.0', () => {
  console.log(`sipaling-backend berjalan di port ${config.port}. Dokumentasi: /api/docs`);
  if (config.demoMode) {
    console.warn(
      config.whatsapp.fonnteEnabled
        ? 'DEMO_MODE aktif (akun contoh & simulasi bayar aktif). Jangan dipakai dengan data pelanggan asli.'
        : 'DEMO_MODE aktif: OTP selalu 123456. Jangan dipakai dengan data pelanggan asli.',
    );
  }
  if (config.whatsapp.fonnteEnabled && !config.whatsapp.enabled) console.log('WhatsApp aktif via Fonnte.');
  if (!config.whatsapp.enabled && !config.whatsapp.fonnteEnabled) {
    console.warn('WhatsApp belum diatur: OTP dan pesan hanya ditulis di log ini.');
  }
  if (!config.redisUrl) console.warn('REDIS_URL kosong: posisi GPS disimpan di memori proses.');
});

function shutdown() {
  clearInterval(expiryTimer);
  closeSockets();
  server.close(async () => {
    await Promise.allSettled([pool.end(), kv.close()]);
    process.exit(0);
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
