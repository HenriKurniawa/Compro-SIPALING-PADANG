const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helper');

before(h.start);
after(h.stop);

const RIDER_PHONE = 'ExponentPushToken[riderriderrider]';
const CUSTOMER_PHONE = 'ExponentPushToken[customercustomer]';
const register = (token, phone) => h.ok('POST', '/users/me/push-token', { token, body: { token: phone } });
const tokens = async () => (await h.query('SELECT token FROM push_tokens ORDER BY token')).rows.map((r) => r.token);

test('notifikasi HP mengikuti status pesanan antar', async () => {
  const rider = await h.login('rider@gmail.com');
  const customer = await h.login('customer@gmail.com');
  assert.equal((await h.call('POST', '/users/me/push-token', { token: rider, body: { token: 'ngawur' } })).status, 400);
  await register(rider, RIDER_PHONE);
  await register(customer, CUSTOMER_PHONE);
  await h.startWorking(rider);

  const order = await h.ok('POST', '/orders', {
    token: customer,
    body: {
      cartId: 'GRB-012', type: 'antar', items: [{ menuId: 'rendang', qty: 2 }], address: 'Jl. Kertajaya 10',
      location: h.BUDI_POSITION,
    },
  });
  assert.equal((await h.waitPush(RIDER_PHONE, 'Pesanan baru')).data.orderId, order.id);
  await h.ok('POST', `/orders/${order.id}/accept`, { token: rider });
  await h.waitPush(CUSTOMER_PHONE, 'Pesananmu diterima');
  await h.ok('POST', `/orders/${order.id}/payment`, { token: customer, body: { method: 'qris' } });
  await h.waitPush(RIDER_PHONE, 'Cek pembayaran');
  await h.ok('POST', `/orders/${order.id}/verify-payment`, { token: rider });
  await h.waitPush(CUSTOMER_PHONE, 'Pembayaran dikonfirmasi');
  await h.ok('POST', `/orders/${order.id}/deliver`, { token: rider });
  await h.waitPush(CUSTOMER_PHONE, 'Pesanan sedang diantar');
  await h.ok('POST', `/orders/${order.id}/complete`, { token: rider });
  await h.waitPush(CUSTOMER_PHONE, 'Pesanan selesai');
});

test('HP yang logout atau aplikasinya dihapus tidak lagi menerima notifikasi', async () => {
  const customer = await h.login('customer@gmail.com');
  await register(customer, 'ExponentPushToken[sudahdihapus]');
  await require('../src/services/push.service').sendToUser('CUS-0001', 'Tes', 'Isi');
  assert.deepEqual(await tokens(), [CUSTOMER_PHONE, RIDER_PHONE].sort());

  await register(customer, CUSTOMER_PHONE); // HP yang sama, sesi baru
  await h.ok('POST', '/auth/logout', { token: customer });
  assert.deepEqual(await tokens(), [RIDER_PHONE]);
});

test('posisi dari latar belakang lewat HTTP', async () => {
  const rider = await h.login('budi.grb012');
  await h.ok('PATCH', '/riders/me/status', { token: rider, body: { isWorking: false } });
  assert.equal((await h.call('POST', '/riders/me/location', { token: rider, body: h.BUDI_POSITION })).status, 409);
  await h.ok('PATCH', '/riders/me/status', { token: rider, body: { isWorking: true } });
  assert.equal((await h.call('POST', '/riders/me/location', { token: rider, body: h.BUDI_POSITION })).status, 204);
  const carts = await h.ok('GET', `/carts/nearby?lat=${h.BUDI_POSITION.lat}&lng=${h.BUDI_POSITION.lng}`);
  assert.equal(carts[0].id, 'GRB-012');
});

test('lupa password: kode sekali pakai dan sesi lama keluar', async () => {
  const phone = '6281298765432';
  const old = await h.login('customer@gmail.com');
  await register(old, CUSTOMER_PHONE);
  const unknown = await h.call('POST', '/auth/password/request-otp', { body: { phone: '6289999999999' } });
  const known = await h.call('POST', '/auth/password/request-otp', { body: { phone } });
  assert.deepEqual(unknown, known, 'jawaban tidak membocorkan nomor terdaftar');
  assert.equal((await h.call('POST', '/auth/password/verify-otp', { body: { phone: '6289999999999', code: '123456' } })).status, 400);
  assert.equal((await h.call('POST', '/auth/register/verify-otp', { body: { phone, code: '123456' } })).status, 400, 'beda tujuan');

  const { resetToken } = await h.ok('POST', '/auth/password/verify-otp', { body: { phone, code: '123456' } });
  assert.equal((await h.call('GET', '/auth/me', { token: resetToken })).status, 401);
  const session = await h.ok('POST', '/auth/password/complete', { body: { resetToken, password: 'passwordbaru' } });
  assert.equal((await h.call('POST', '/auth/password/complete', { body: { resetToken, password: 'passwordlain' } })).status, 400);
  assert.equal((await h.call('GET', '/auth/me', { token: old })).status, 401);
  assert.equal((await h.call('GET', '/auth/me', { token: session.token })).status, 200);
  assert.equal((await h.call('POST', '/auth/login', { body: { identifier: phone, password: h.PASSWORD } })).status, 401);
  assert.ok(!(await tokens()).includes(CUSTOMER_PHONE));
});
