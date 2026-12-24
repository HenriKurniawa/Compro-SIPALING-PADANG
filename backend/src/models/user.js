const customer = (u) => ({ id: u.id, name: u.name, phone: u.phone });

const rider = (u, isWorking) => ({
  id: u.id,
  name: u.name,
  phone: u.phone,
  username: u.username ?? '',
  cartId: u.cart_id,
  warehouse: u.branch,
  isWorking,
});

const korlap = (u) => ({ id: u.id, name: u.name, username: u.username, region: u.branch, phone: u.phone ?? '' });

const warehouseAdmin = (u) => ({
  id: u.id,
  name: u.name,
  warehouse: u.branch,
  activated: true,
  username: u.username,
  phone: u.phone ?? '',
  role: 'Warehouse Officer',
});

module.exports = { customer, rider, korlap, warehouseAdmin };
