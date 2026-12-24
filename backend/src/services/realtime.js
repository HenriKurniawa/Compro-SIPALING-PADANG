const { WebSocketServer } = require('ws');
const config = require('../config');
const auth = require('./auth.service');
const tracking = require('./tracking.service');
const { validate, coordinate } = require('../utils/validate');
const { distanceKm, round2 } = require('../utils/format');

// Koneksi WebSocket yang sedang terbuka. Setiap socket menyimpan akun di socket.user.
const sockets = new Set();

const send = (socket, type, payload) => {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify({ type, ...payload }));
};

function sendToUser(userId, type, payload) {
  for (const socket of sockets) if (socket.user.id === userId) send(socket, type, payload);
}

function closeUser(userId) {
  for (const socket of sockets) if (socket.user.id === userId) socket.close(1000, 'Sesi berakhir');
}

/** Korlap menerima semua rider di wilayahnya, customer hanya rider dalam radius posisinya. */
function publishRider(type, rider, position) {
  for (const socket of sockets) {
    if (socket.user.role === 'korlap' && socket.user.branch_id === rider.branch_id) {
      send(socket, type, { riderId: rider.id, cartId: rider.cart_id, position });
    } else if (socket.user.role === 'customer' && socket.area) {
      const distance = position ? distanceKm(socket.area, position) : null;
      if (distance === null || distance <= config.radiusKm) {
        send(socket, type, {
          cartId: rider.cart_id,
          ...(position ? { position, distanceKm: round2(distance) } : {}),
        });
      }
    }
  }
}

/** Menyimpan posisi rider lalu meneruskannya. false = rider belum mulai bekerja. */
async function receivePosition(user, position) {
  if (!(await tracking.savePosition(user.id, position))) return false;
  publishRider('rider:moved', user, position);
  return true;
}

async function onMessage(socket, raw) {
  let message;
  try {
    message = JSON.parse(raw);
  } catch {
    return send(socket, 'error', { message: 'Pesan harus berupa JSON.' });
  }
  const { user } = socket;
  // Aplikasi Rider memakai "location"; "rider:position" adalah nama event di SDD.
  if (user.role === 'rider' && ['location', 'rider:position'].includes(message?.type)) {
    if (!(await receivePosition(user, validate(coordinate(), message)))) send(socket, 'error', { message: 'Tekan Mulai Bekerja sebelum mengirim lokasi.' });
  } else if (user.role === 'customer' && message?.type === 'subscribe') {
    socket.area = validate(coordinate(), message);
    send(socket, 'subscribed', {});
  } else {
    send(socket, 'error', { message: 'Jenis pesan tidak dikenal.' });
  }
}

function attach(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  server.on('upgrade', async (req, tcp, head) => {
    tcp.on('error', () => {});
    const reject = (status) => tcp.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    try {
      const url = new URL(req.url, 'http://localhost');
      if (!/^(\/api)?\/ws\/tracking\/?$/.test(url.pathname)) return reject('404 Not Found');
      const { user } = await auth.authenticate(url.searchParams.get('token') ?? '');
      wss.handleUpgrade(req, tcp, head, (socket) => {
        socket.user = user;
        socket.alive = true;
        sockets.add(socket);
        socket.on('pong', () => (socket.alive = true));
        socket.on('close', () => sockets.delete(socket));
        socket.on('error', () => socket.terminate());
        socket.on('message', (raw) =>
          onMessage(socket, raw).catch((err) => {
            if (!err.status) console.error(err);
            send(socket, 'error', { message: err.status ? err.message : 'Terjadi kesalahan di server.' });
          }),
        );
      });
    } catch (err) {
      reject(err.status ? '401 Unauthorized' : '500 Internal Server Error');
    }
  });

  // Ping juga menjaga koneksi tetap terbuka saat melewati Nginx / Cloudflare.
  const heartbeat = setInterval(() => {
    for (const socket of sockets) {
      if (!socket.alive) socket.terminate();
      socket.alive = false;
      if (socket.readyState === socket.OPEN) socket.ping();
    }
  }, 30_000);
  server.on('close', () => clearInterval(heartbeat));
  return () => {
    for (const socket of sockets) socket.terminate();
  };
}

module.exports = { attach, sendToUser, closeUser, publishRider, receivePosition };
