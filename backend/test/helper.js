// Test memakai PostgreSQL sungguhan. Isi database ini DIHAPUS setiap kali test berjalan.
const url = process.env.TEST_DATABASE_URL || 'postgres://sipaling:sipaling@localhost:5432/sipaling_test';
if (!new URL(url).pathname.endsWith('_test')) throw new Error('Nama database untuk test harus berakhiran _test.');

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: url,
  REDIS_URL: process.env.TEST_REDIS_URL || '',
  DEMO_MODE: 'true',
  PUBLIC_API_URL: 'http://demo.test/api',
  WHATSAPP_APP_SECRET: 'rahasia-webhook',
  WHATSAPP_TOKEN: '',
  FONNTE_TOKEN: '',
  QRIS_STATIC_PAYLOAD: '',
  GPS_STALE_SECONDS: '60',
});

// Pengganti server Expo Push: mencatat semua notifikasi yang dikirim backend.
const http = require('node:http');
const pushed = [];
const pushServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const messages = JSON.parse(Buffer.concat(chunks));
  pushed.push(...messages);
  res.end(JSON.stringify({
    data: messages.map((m) =>
      m.to.includes('sudahdihapus') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' }),
  }));
});

async function waitPush(to, title) {
  for (let i = 0; i < 60; i++) {
    const found = pushed.find((m) => m.to === to && m.title === title);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Notifikasi "${title}" tidak terkirim`);
}

const WebSocket = require('ws');
const { pool, query } = require('../src/config/db');
const kv = require('../src/config/kv');

const BUDI_POSITION = { lat: -7.2794, lng: 112.7792 };
const PASSWORD = 'naspad2026';

let server;
let closeSockets;
let base;

async function start() {
  await new Promise((resolve) => pushServer.listen(0, resolve));
  require('../src/config').push.url = `http://localhost:${pushServer.address().port}`;
  await query('DROP SCHEMA public CASCADE');
  await query('CREATE SCHEMA public');
  await require('../database/migrate').migrate();
  await require('../database/seed').seed();
  server = http.createServer(require('../src/app'));
  closeSockets = require('../src/services/realtime').attach(server);
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}/api`;
}

async function stop() {
  closeSockets();
  pushServer.closeAllConnections();
  pushServer.close();
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
  await kv.close();
}

async function call(method, path, { token, body, headers } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch {
    // bukan JSON
  }
  return { status: res.status, data };
}

/** Seperti call, tetapi gagal bila status bukan 2xx. */
async function ok(method, path, options) {
  const res = await call(method, path, options);
  if (res.status >= 300) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(res.data)}`);
  return res.data;
}

const login = async (identifier, password = PASSWORD) =>
  (await ok('POST', '/auth/login', { body: { identifier, password } })).token;

/** Koneksi WebSocket dengan next(type) untuk menunggu event tertentu. */
async function connect(token) {
  const socket = new WebSocket(`${base.replace('http', 'ws')}/ws/tracking?token=${token}`);
  const inbox = [];
  const waiting = [];
  socket.on('message', (raw) => {
    inbox.push(JSON.parse(raw));
    waiting.splice(0).forEach((check) => check());
  });
  await new Promise((resolve, reject) => socket.once('open', resolve).once('error', reject));
  return {
    inbox,
    socket,
    send: (message) => socket.send(JSON.stringify(message)),
    next: (type) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Event ${type} tidak datang`)), 3000);
        const check = () => {
          const index = inbox.findIndex((m) => m.type === type);
          if (index < 0) return waiting.push(check);
          clearTimeout(timer);
          resolve(inbox.splice(index, 1)[0]);
        };
        check();
      }),
  };
}

/** Rider mulai bekerja dan mengirim satu posisi. */
async function startWorking(token, position = BUDI_POSITION) {
  await ok('PATCH', '/riders/me/status', { token, body: { isWorking: true } });
  const { user } = await ok('GET', '/auth/me', { token });
  await require('../src/services/tracking.service').savePosition(user.id, position);
}

module.exports = { pushed, waitPush, start, stop, call, ok, login, connect, startWorking, query, kv, BUDI_POSITION, PASSWORD };
