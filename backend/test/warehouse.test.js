const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helper');
const { dynamicQris, crc16 } = require('../src/utils/qris');

let admin;
let rider;
let korlap;

before(async () => {
  await h.start();
  admin = await h.login('adminwarehouse@gmail.com');
  rider = await h.login('rider@gmail.com');
  korlap = await h.login('korlap@gmail.com');
});
after(h.stop);

const inventory = () => h.ok('GET', '/warehouse/inventory', { token: admin });

test('stok masuk menambah stok gudang dan bisa dihapus selama belum dialokasikan', async () => {
  const start = await inventory();
  assert.equal(start['Rendang Sapi'], 180);
  const batch = await h.ok('POST', '/warehouse/stock-in', {
    token: admin, body: { date: '2026-12-24', time: '06:30', items: [{ menu: 'rendang sapi', qty: 50, note: 'Batch pagi' }] },
  });
  assert.deepEqual([batch.date, batch.time, batch.by], ['2026-12-24', '06:30', 'Admin Kertajaya']);
  assert.deepEqual(batch.items, [{ menu: 'Rendang Sapi', qty: 50, note: 'Batch pagi' }]);
  assert.equal((await inventory())['Rendang Sapi'], 230);
  await h.ok('DELETE', `/warehouse/stock-in/${batch.id}`, { token: admin });
  assert.equal((await inventory())['Rendang Sapi'], 180);
  const [seeded] = await h.ok('GET', '/warehouse/stock-in', { token: admin });
  assert.equal((await h.call('DELETE', `/warehouse/stock-in/${seeded.id}`, { token: admin })).status, 409);
  assert.equal((await h.call('POST', '/warehouse/stock-in', { token: admin, body: { items: [{ menu: 'Pizza', qty: 1 }] } })).status, 400);
});

test('alokasi bersamaan tidak bisa melebihi stok gudang', async () => {
  const riders = await h.ok('GET', '/warehouse/riders', { token: admin });
  const riderId = riders.find((r) => r.gerobak === 'GRB-012').id;
  const allocate = (qty) =>
    h.call('POST', '/warehouse/stock-out', { token: admin, body: { riderId, items: [{ menu: 'Ayam Pop', qty }] } });
  const results = await Promise.all([allocate(100), allocate(100), allocate(100)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
  const { id, status } = results.find((r) => r.status === 201).data;
  assert.equal(status, 'Menunggu');
  assert.equal((await inventory())['Ayam Pop'], 80);
  await h.ok('DELETE', `/warehouse/stock-out/${id}`, { token: admin });
  assert.equal((await inventory())['Ayam Pop'], 180, 'stok kembali saat alokasi dibatalkan');
  assert.equal((await h.call('POST', `/riders/me/allocations/${id}/confirm`, { token: rider })).status, 409);
});

test('konfirmasi rider menambah stok gerobak satu kali', async () => {
  const pending = (await h.ok('GET', '/riders/me/allocations', { token: rider })).find((a) => a.status === 'menunggu');
  const confirm = () => h.call('POST', `/riders/me/allocations/${pending.id}/confirm`, { token: rider });
  const results = await Promise.all([confirm(), confirm(), confirm()]);
  assert.ok(results.every((r) => r.status === 200 && r.data.status === 'dikonfirmasi'));
  const stock = async () => (await h.ok('GET', '/riders/me/menu', { token: rider })).find((m) => m.id === 'perkedel').stock;
  assert.equal(await stock(), 30);

  await h.ok('PUT', '/riders/me/stock', { token: rider, body: { stocks: [{ menuId: 'perkedel', stock: 12 }] } });
  assert.equal(await stock(), 12);
  assert.equal((await h.call('PUT', '/riders/me/stock', { token: rider, body: { stocks: [{ menuId: 'perkedel', stock: -1 }] } })).status, 400);
  const { user } = await h.ok('GET', '/auth/me', { token: rider });
  const { history } = await h.ok('GET', `/warehouse/riders/${user.id}/stock`, { token: admin });
  assert.deepEqual([history[0].before, history[0].after, history[0].reason], [30, 12, 'koreksi']);
});

test('CRUD menu', async () => {
  const menu = await h.ok('POST', '/warehouse/menu', { token: admin, body: { name: 'Gulai Tunjang', price: 21000 } });
  assert.equal(menu.id, 'gulai-tunjang');
  assert.equal((await h.call('POST', '/warehouse/menu', { token: admin, body: { name: 'gulai tunjang', price: 1 } })).status, 409);
  await h.ok('PATCH', `/warehouse/menu/${menu.id}`, { token: admin, body: { price: 22000, active: false } });
  assert.ok(!(await h.ok('GET', '/public/menu')).some((m) => m.id === menu.id));
  const all = await h.ok('GET', '/warehouse/menu', { token: admin });
  assert.deepEqual(all.find((m) => m.id === menu.id), { ...menu, price: 22000, active: false });
});

test('daftarkan rider, reset password, dan nonaktifkan', async () => {
  const body = { name: 'Andi Saputra', phone: '0857 9900 1122', cartId: 'grb-019', username: 'andi.grb019', password: 'rahasia123' };
  const created = await h.ok('POST', '/warehouse/riders', { token: admin, body });
  assert.deepEqual([created.gerobak, created.phone], ['GRB-019', '6285799001122']);
  assert.equal((await h.call('POST', '/warehouse/riders', { token: admin, body: { ...body, phone: '085799001133', username: 'lain' } })).status, 409);

  const token = await h.login('085799001122', 'rahasia123');
  const darmo = await h.login('admin.darmo');
  assert.equal((await h.call('PATCH', `/warehouse/riders/${created.id}`, { token: darmo, body: { active: false } })).status, 404);
  await h.ok('PATCH', `/warehouse/riders/${created.id}`, { token: admin, body: { password: 'rahasia456' } });
  assert.equal((await h.call('GET', '/auth/me', { token })).status, 401);
  await h.login('andi.grb019', 'rahasia456');
  await h.ok('PATCH', `/warehouse/riders/${created.id}`, { token: admin, body: { active: false } });
  assert.equal((await h.call('POST', '/auth/login', { body: { identifier: 'andi.grb019', password: 'rahasia456' } })).status, 401);
});

test('GPS rider sampai ke Korlap dan customer lewat WebSocket', async () => {
  const customer = await h.login('customer@gmail.com');
  const riderSocket = await h.connect(rider);
  const korlapSocket = await h.connect(korlap);
  const customerSocket = await h.connect(customer);
  await assert.rejects(h.connect('token-palsu'));

  riderSocket.send({ type: 'location', ...h.BUDI_POSITION });
  assert.match((await riderSocket.next('error')).message, /Mulai Bekerja/);

  customerSocket.send({ type: 'subscribe', lat: -7.28, lng: 112.779 });
  await customerSocket.next('subscribed');
  await h.ok('PATCH', '/riders/me/status', { token: rider, body: { isWorking: true } });
  await korlapSocket.next('rider:active');
  riderSocket.send({ type: 'location', ...h.BUDI_POSITION, recordedAt: new Date().toISOString() });
  assert.deepEqual((await korlapSocket.next('rider:moved')).position, h.BUDI_POSITION);
  assert.equal((await customerSocket.next('rider:moved')).cartId, 'GRB-012');

  const find = async () => (await h.ok('GET', '/riders/active', { token: korlap })).find((r) => r.cartId === 'GRB-012');
  assert.deepEqual([(await find()).status, (await find()).position], ['active', h.BUDI_POSITION]);

  // GPS berhenti mengirim: rider tidak lagi dianggap aktif, posisi terakhir tetap terlihat.
  const { user } = await h.ok('GET', '/auth/me', { token: rider });
  const old = new Date(Date.now() - 61_000).toISOString();
  await h.kv.set(`position:${user.id}`, JSON.stringify({ ...h.BUDI_POSITION, at: old }), 60);
  assert.deepEqual([(await find()).status, (await find()).position], ['inactive', h.BUDI_POSITION]);
  assert.deepEqual(await h.ok('GET', '/carts/nearby?lat=-7.28&lng=112.779'), []);

  await h.ok('POST', '/auth/logout', { token: rider });
  await korlapSocket.next('rider:inactive');
  const stopped = await find();
  assert.deepEqual([stopped.status, stopped.position], ['inactive', null]);
  assert.ok(stopped.shiftEndedAt);
  korlapSocket.socket.close();
  customerSocket.socket.close();
});

test('QRIS statis diubah menjadi nominal tetap dengan CRC yang benar', () => {
  assert.equal(crc16('123456789'), '29B1');
  const body = '00020101021126180014ID.CO.QRIS.WWW5204581253033605802ID5915SIPALING NASPAD6008SURABAYA6304';
  const result = dynamicQris(body + crc16(body), 36000);
  assert.match(result, /^000201010212/);
  assert.match(result, /5405360005802ID/);
  assert.equal(result.slice(-4), crc16(result.slice(0, -4)));
});
