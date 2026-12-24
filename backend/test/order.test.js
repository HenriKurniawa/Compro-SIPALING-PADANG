const crypto = require('node:crypto');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helper');

let customer;
let rider;
const near = { lat: -7.2801, lng: 112.7795 };
const antar = { cartId: 'GRB-012', type: 'antar', location: near, address: 'Jl. Kertajaya Indah 7' };
const items = [{ menuId: 'rendang', qty: 2 }];

const order = (body, token = customer) => h.call('POST', '/orders', { token, body });
const act = (id, action, body, token = rider) => h.call('POST', `/orders/${id}/${action}`, { token, body });

before(async () => {
  await h.start();
  customer = await h.login('customer@gmail.com');
  rider = await h.login('rider@gmail.com');
});
after(h.stop);

test('gerobak baru terlihat setelah rider bekerja dan mengirim GPS', async () => {
  const path = `/carts/nearby?lat=${near.lat}&lng=${near.lng}`;
  assert.deepEqual(await h.ok('GET', path, { token: customer }), []);
  assert.equal((await order({ ...antar, items })).status, 409);

  await h.startWorking(rider);
  const [cart] = await h.ok('GET', path, { token: customer });
  assert.equal(cart.id, 'GRB-012');
  assert.ok(cart.distanceKm < 0.2);
  assert.equal(cart.stock.find((s) => s.menuId === 'rendang').stock, 20);
  assert.equal(cart.riderPhone, '6281234567890');
  const [guestView] = await h.ok('GET', path);
  assert.equal(guestView.riderPhone, '', 'nomor rider tidak dibuka untuk tamu');
  assert.deepEqual(await h.ok('GET', '/carts/nearby?lat=-6.2&lng=106.8', { token: customer }), []);
});

test('validasi pesanan', async () => {
  const cases = [
    [{ ...antar, items: [{ menuId: 'telor', qty: 1 }] }, 400], // di bawah minimum antar
    [{ ...antar, items: [{ menuId: 'rendang', qty: 21 }] }, 409], // melebihi stok
    [{ ...antar, location: { lat: -7.35, lng: 112.7 }, items }, 400], // di luar 1,5 km
    [{ ...antar, address: '', items }, 400],
    [{ ...antar, items: [] }, 400],
    [{ ...antar, items: [{ menuId: 'rendang', qty: -1 }] }, 400],
    [{ ...antar, items: [{ menuId: 'pizza', qty: 1 }] }, 400],
    [{ ...antar, cartId: 'GRB-999', items }, 404],
  ];
  for (const [body, status] of cases) assert.equal((await order(body)).status, status, JSON.stringify(body));
});

test('alur antar dari pesan sampai selesai, dengan harga dari server', async () => {
  const riderSocket = await h.connect(rider);
  const created = (await order({ ...antar, items: [{ menuId: 'rendang', qty: 2, price: 1 }] })).data;
  assert.equal(created.status, 'menunggu_rider');
  assert.equal(created.total, 36000);
  assert.equal((await riderSocket.next('order:requested')).order.id, created.id);
  assert.equal((await order({ ...antar, items })).status, 409, 'hanya satu pesanan aktif');

  const [incoming] = await h.ok('GET', '/riders/me/orders?status=baru', { token: rider });
  assert.equal(incoming.status, 'baru');
  assert.equal(incoming.customerPhone, '6281298765432');

  assert.equal((await act(created.id, 'verify-payment')).status, 409, 'tidak bisa melompati status');
  assert.equal((await act(created.id, 'accept')).data.status, 'menunggu_bayar');
  assert.equal((await act(created.id, 'accept')).status, 409);

  const waiting = await h.ok('GET', `/orders/${created.id}`, { token: customer });
  const demo = new URL(waiting.whatsappUrl);
  assert.equal(demo.pathname, '/api/demo/whatsapp');
  assert.match((await h.call('GET', `/demo/whatsapp${demo.search}`)).data, /QRIS/);
  const paid = await h.call('POST', `/demo/whatsapp${demo.search}`, {
    body: 'method=qris', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  assert.equal(paid.status, 200);

  assert.equal((await act(created.id, 'verify-payment')).data.status, 'diproses');
  assert.equal((await act(created.id, 'complete')).status, 409, 'pesanan antar harus diantar dulu');
  assert.equal((await act(created.id, 'deliver')).data.status, 'diantar');
  const tracked = await h.ok('GET', `/orders/${created.id}`, { token: customer });
  assert.deepEqual(tracked.cartLocation, h.BUDI_POSITION);
  assert.equal((await act(created.id, 'complete')).data.status, 'selesai');
  assert.equal((await act(created.id, 'complete')).status, 409, 'poin tidak bisa bertambah dua kali');

  assert.equal((await h.ok('GET', '/customers/me/loyalty', { token: customer })).points, 1);
  assert.deepEqual(await h.ok('GET', '/customers/me/orders?active=true', { token: customer }), []);
  const [history] = await h.ok('GET', '/customers/me/orders', { token: customer });
  assert.equal(history.id, created.id);
  assert.equal(history.cartLocation, undefined);
  riderSocket.socket.close();
});

test('pesanan orang lain tidak bisa dibuka atau diubah', async () => {
  const other = await h.login('sinta.grb007');
  const created = (await order({ ...antar, type: 'pickup', items })).data;
  assert.equal((await h.call('GET', `/orders/${created.id}`, { token: other })).status, 404);
  assert.equal((await act(created.id, 'accept', undefined, other)).status, 404);
  await h.ok('POST', `/orders/${created.id}/cancel`, { token: customer });
  assert.equal((await act(created.id, 'accept')).status, 409);
});

test('klik pesan bersamaan hanya membuat satu pesanan', async () => {
  const results = await Promise.all(Array.from({ length: 5 }, () => order({ ...antar, items })));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409]);
  const { id } = results.find((r) => r.status === 201).data;
  assert.equal((await act(id, 'reject', {})).status, 400, 'alasan wajib');
  assert.equal((await act(id, 'reject', { reason: 'Stok menu habis' })).status, 204);
  const rejected = await h.ok('GET', `/orders/${id}`, { token: customer });
  assert.deepEqual([rejected.status, rejected.rejectReason], ['ditolak', 'Stok menu habis']);
});

test('urutan SDD: rider menerima dulu, baru customer memilih menu', async () => {
  const { id } = await h.ok('POST', '/orders/requests', { token: customer, body: antar });
  assert.equal((await h.call('PUT', `/orders/${id}/items`, { token: customer, body: { items } })).status, 409);
  assert.equal((await act(id, 'accept')).data.status, 'menunggu_menu');
  const chosen = await h.ok('PUT', `/orders/${id}/items`, { token: customer, body: { items } });
  assert.deepEqual([chosen.status, chosen.total], ['menunggu_bayar', 36000]);
  await h.ok('POST', `/orders/${id}/cancel`, { token: customer });
});

test('chatbot WhatsApp mencatat pembayaran sekali saja', async () => {
  const { id } = (await order({ ...antar, type: 'pickup', items })).data;
  await act(id, 'accept');
  const send = (messageId, text, secret = 'rahasia-webhook') => {
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { messages: [{ id: messageId, from: '6281298765432', type: 'text', text: { body: text } }] } }] }],
    });
    const signature = `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
    return h.call('POST', '/webhooks/whatsapp', {
      body, headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signature },
    });
  };
  assert.equal((await send('m0', '1', 'palsu')).status, 401);
  assert.equal((await send('m1', `Halo, konfirmasi pesanan ${id}`)).status, 200);
  assert.equal((await h.ok('GET', `/orders/${id}`, { token: customer })).status, 'menunggu_bayar');
  await send('m2', '2');
  await send('m2', '2');
  const paid = await h.ok('GET', `/orders/${id}`, { token: customer });
  assert.deepEqual([paid.status, paid.paymentMethod], ['verifikasi', 'tunai']);
  assert.equal((await h.call('POST', `/orders/${id}/cancel`, { token: customer })).status, 409);
  await act(id, 'verify-payment');
  assert.equal((await act(id, 'deliver')).status, 409, 'pick up tidak diantar');
  assert.equal((await act(id, 'complete')).data.status, 'selesai');
});

test('pesanan offline, member, dan reward setelah 10 transaksi', async () => {
  const sell = (body) => h.call('POST', '/riders/me/transactions', { token: rider, body });
  assert.equal((await sell({ items, method: 'tunai', cashReceived: 1000 })).status, 400);
  const cash = (await sell({ items, method: 'tunai', cashReceived: 50000 })).data;
  assert.deepEqual([cash.total, cash.change, cash.memberName], [36000, 14000, undefined]);

  const memberPhone = '081298765432';
  assert.equal((await sell({ items, method: 'qris', memberPhone, rewardMenuId: 'rendang' })).status, 409, 'belum punya reward');
  for (let i = 0; i < 8; i++) assert.equal((await sell({ items, method: 'qris', memberPhone })).status, 201);
  const member = await h.ok('GET', `/members/${memberPhone}`, { token: rider });
  assert.deepEqual([member.completedTransactions, member.rewardAvailable], [10, true]);
  assert.equal((await h.call('GET', '/members/081200000000', { token: rider })).status, 404);

  // Reward dipakai di pesanan online, lalu kembali saat pesanan dibatalkan.
  const { id } = (await order({ ...antar, items })).data;
  const withReward = await h.ok('POST', `/orders/${id}/reward`, { token: customer, body: { menuId: 'rendang' } });
  assert.deepEqual([withReward.total, withReward.reward.discount], [18000, 18000]);
  assert.equal((await h.call('POST', `/orders/${id}/reward`, { token: customer, body: { menuId: 'rendang' } })).status, 409);
  assert.equal((await h.ok('GET', '/customers/me/loyalty', { token: customer })).rewards, 0);
  await h.ok('POST', `/orders/${id}/cancel`, { token: customer });
  assert.equal((await h.ok('GET', '/customers/me/loyalty', { token: customer })).rewards, 1);

  const free = (await sell({ items, method: 'tunai', cashReceived: 18000, memberPhone, rewardMenuId: 'rendang' })).data;
  assert.deepEqual([free.total, free.change], [18000, 0]);
  assert.equal((await sell({ items, method: 'qris', memberPhone, rewardMenuId: 'rendang' })).status, 409, 'reward hanya sekali');

  // Paket nasi + lauk: satu nasi ikut gratis, dan nasi saja tidak bisa dipilih sebagai lauk.
  for (let i = 0; i < 9; i++) assert.equal((await sell({ items, method: 'qris', memberPhone })).status, 201);
  const meal = [{ menuId: 'nasi', qty: 2 }, { menuId: 'rendang', qty: 1 }];
  assert.equal((await sell({ items: meal, method: 'qris', memberPhone, rewardMenuId: 'nasi' })).status, 400);
  assert.equal((await sell({ items: meal, method: 'qris', memberPhone, rewardMenuId: 'rendang' })).data.total, 5000);
  assert.equal((await h.ok('GET', '/riders/me/menu', { token: rider })).find((m) => m.id === 'rendang').stock, 20, 'stok tetap manual');
});

test('riwayat rider dan laporan gudang menghitung total yang sama', async () => {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
  const list = await h.ok('GET', `/riders/me/transactions?from=${today}&to=${today}`, { token: rider });
  const total = list.reduce((sum, t) => sum + t.total, 0);
  const admin = await h.login('adminwarehouse@gmail.com');
  const [report] = await h.ok('GET', `/warehouse/reports?from=${today}&to=${today}`, { token: admin });
  assert.deepEqual([report.total, report.transactions, report.cash + report.qris], [total, list.length, total]);
  assert.equal(report.items.reduce((sum, i) => sum + i.qty * i.price, 0) - report.discount, total);
  const online = await h.ok('GET', `/riders/me/transactions?from=${today}&to=${today}&source=online`, { token: rider });
  assert.equal(online.length, 2);
  const darmo = await h.login('admin.darmo');
  assert.deepEqual(await h.ok('GET', '/warehouse/reports', { token: darmo }), []);
});

test('pesanan yang tidak dijawab ditutup otomatis', async () => {
  const { id } = (await order({ ...antar, items })).data;
  const { expireOrders } = require('../src/services/order.service');
  assert.equal(await expireOrders(), 0);
  await h.query(`UPDATE orders SET updated_at = now() - interval '11 minutes' WHERE id = $1`, [id]);
  assert.equal(await expireOrders(), 1);
  const expired = await h.ok('GET', `/orders/${id}`, { token: customer });
  assert.deepEqual([expired.status, expired.rejectReason], ['ditolak', 'Rider tidak merespons']);
});
