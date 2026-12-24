const { Router } = require('express');
const { requireRole, optionalAuth } = require('../middleware/auth');
const { validate } = require('../utils/validate');

const endpoints = [
  ...require('../controllers/public.controller'),
  ...require('../controllers/auth.controller'),
  ...require('../controllers/order.controller'),
  ...require('../controllers/rider.controller'),
  ...require('../controllers/warehouse.controller'),
];

const router = Router();

/**
 * Setiap endpoint: { method, path, roles, query, body, status, handler }.
 * roles: tidak diisi = publik, 'optional' = login tidak wajib, [] = semua role, [..] = role tertentu.
 * Handler mengembalikan data JSON. undefined = 204 tanpa isi.
 */
for (const { method, path, roles, query, body, status = 200, handler } of endpoints) {
  const guards = roles === undefined ? [] : [roles === 'optional' ? optionalAuth : requireRole(...roles)];
  router[method](path, ...guards, async (req, res) => {
    const result = await handler({
      req,
      res,
      user: req.user,
      session: req.session,
      params: req.params,
      query: query && validate(query, req.query),
      body: body && validate(body, req.body),
    });
    if (res.headersSent) return;
    if (result === undefined) res.status(204).end();
    else res.status(status).json(result);
  });
}

module.exports = { router, endpoints };
