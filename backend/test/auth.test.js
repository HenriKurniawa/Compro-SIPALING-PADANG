const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helper');

before(h.start);
after(h.stop);

test('keempat akun contoh bisa login tanpa menyebut role', async () => {
  const accounts = {
    'adminwarehouse@gmail.com': 'warehouse',
    'korlap@gmail.com': 'korlap',
    'rider@gmail.com': 'rider',
    'Customer@Gmail.com ': 'customer',
  };
  for (const [identifier, role] of Object.entries(accounts)) {
    const res = await h.ok('POST', '/auth/login', { body: { identifier, password: h.PASSWORD } });
    assert.equal(res.role, role);
    const me = await h.ok('GET', '/auth/me', { token: res.token });
    assert.deepEqual(me, { role, user: res.user });
  }
});

test('login lewat nomor HP dan username, bentuk respon sesuai aplikasi', async () => {
  const customer = await h.ok('POST', '/auth/login', {
    body: { identifier: '0812-9876-5432', password: h.PASSWORD, role: 'customer' },
  });
  assert.equal(customer.customer.phone, '6281298765432');
  const rider = await h.ok('POST', '/auth/login', {
    body: { identifier: 'budi.grb012', password: h.PASSWORD, role: 'rider' },
  });
  assert.deepEqual([rider.rider.cartId, rider.rider.warehouse, rider.rider.isWorking], ['GRB-012', 'Kertajaya', false]);
  const korlap = await h.ok('POST', '/auth/login', { body: { username: 'korlap.kertajaya', password: h.PASSWORD } });
  assert.equal(korlap.user.region, 'Kertajaya');
});

test('login ditolak untuk password salah, role lain, dan akun tidak ada', async () => {
  for (const body of [
    { identifier: 'rider@gmail.com', password: 'salah' },
    { identifier: 'rider@gmail.com', password: h.PASSWORD, role: 'customer' },
    { identifier: 'tidakada@gmail.com', password: h.PASSWORD },
  ]) {
    assert.equal((await h.call('POST', '/auth/login', { body })).status, 401);
  }
  const wrongDoor = await h.call('POST', '/warehouse/auth/login', { body: { username: 'budi.grb012', password: h.PASSWORD } });
  assert.equal(wrongDoor.status, 401);
});

test('percobaan login dibatasi', async () => {
  const body = { identifier: 'ditebak@gmail.com', password: 'x' };
  for (let i = 0; i < 10; i++) assert.equal((await h.call('POST', '/auth/login', { body })).status, 401);
  assert.equal((await h.call('POST', '/auth/login', { body })).status, 429);
});

test('hak akses per role', async () => {
  const customer = await h.login('customer@gmail.com');
  const rider = await h.login('rider@gmail.com');
  const korlap = await h.login('korlap@gmail.com');
  assert.equal((await h.call('GET', '/warehouse/inventory')).status, 401);
  assert.equal((await h.call('GET', '/warehouse/inventory', { token: 'ngawur' })).status, 401);
  for (const [token, path] of [
    [customer, '/warehouse/inventory'], [rider, '/warehouse/reports'], [korlap, '/warehouse/riders'],
    [customer, '/riders/active'], [rider, '/customers/me/loyalty'], [customer, '/riders/me/menu'],
  ]) {
    assert.equal((await h.call('GET', path, { token })).status, 403, path);
  }
});

test('pendaftaran dengan OTP lalu ubah password dan hapus akun', async () => {
  const phone = '6285700001111';
  await h.ok('POST', '/auth/register/request-otp', { body: { name: 'Raka Aditya', phone } });
  assert.equal((await h.call('POST', '/auth/register/request-otp', { body: { name: 'Raka Aditya', phone } })).status, 429);
  assert.equal((await h.call('POST', '/auth/register/verify-otp', { body: { phone, code: '000000' } })).status, 400);
  const { registrationToken } = await h.ok('POST', '/auth/register/verify-otp', { body: { phone, code: '123456' } });

  assert.equal((await h.call('GET', '/auth/me', { token: registrationToken })).status, 401);
  assert.equal((await h.call('POST', '/auth/register/complete', { body: { registrationToken, password: 'pendek' } })).status, 400);
  const session = await h.ok('POST', '/auth/register/complete', { body: { registrationToken, password: 'passwordku' } });
  assert.equal((await h.call('POST', '/auth/register/complete', { body: { registrationToken, password: 'passwordku' } })).status, 409);
  assert.deepEqual(await h.ok('GET', '/customers/me/loyalty', { token: session.token }), { points: 0, target: 10, rewards: 0 });

  const other = await h.login(phone, 'passwordku');
  await h.ok('POST', '/customers/me/password', {
    token: session.token, body: { oldPassword: 'passwordku', newPassword: 'passwordbaru' },
  });
  assert.equal((await h.call('GET', '/auth/me', { token: session.token })).status, 200, 'perangkat ini tetap masuk');
  assert.equal((await h.call('GET', '/auth/me', { token: other })).status, 401, 'perangkat lain keluar');

  assert.equal((await h.call('DELETE', '/customers/me', { token: session.token, body: { password: 'salah' } })).status, 400);
  await h.ok('DELETE', '/customers/me', { token: session.token, body: { password: 'passwordbaru' } });
  assert.equal((await h.call('GET', '/auth/me', { token: session.token })).status, 401);
  const { rows } = await h.query('SELECT name, phone FROM users WHERE id = $1', [session.user.id]);
  assert.deepEqual(rows[0], { name: 'Akun dihapus', phone: null });
});

test('kode OTP hangus setelah lima tebakan', async () => {
  const phone = '6285700002222';
  await h.ok('POST', '/auth/register/request-otp', { body: { name: 'Penebak', phone } });
  for (let i = 0; i < 5; i++) await h.call('POST', '/auth/register/verify-otp', { body: { phone, code: '000000' } });
  assert.equal((await h.call('POST', '/auth/register/verify-otp', { body: { phone, code: '123456' } })).status, 400);
});

test('token tidak berlaku setelah logout', async () => {
  const token = await h.login('korlap@gmail.com');
  await h.ok('POST', '/auth/logout', { token });
  assert.equal((await h.call('GET', '/auth/me', { token })).status, 401);
});

test('dokumentasi OpenAPI memuat endpoint utama', async () => {
  const doc = await h.ok('GET', '/openapi.json');
  assert.ok(doc.paths['/orders/{id}/accept'].post);
  assert.ok(doc.paths['/warehouse/stock-out'].post.requestBody);
  assert.equal((await h.call('GET', '/tidak-ada')).status, 404);
  assert.equal((await h.call('POST', '/auth/login', { body: '{rusak', headers: { 'Content-Type': 'application/json' } })).status, 400);
});
