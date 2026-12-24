const auth = require('../services/auth.service');
const { ApiError } = require('../utils/errors');

const bearer = (req) => /^Bearer (.+)$/i.exec(req.get('authorization') ?? '')?.[1];

/** Mewajibkan login. Isi roles untuk membatasi role yang boleh mengakses. */
const requireRole = (...roles) => async (req, res, next) => {
  const token = bearer(req);
  if (!token) throw new ApiError(401, 'Silakan masuk dulu.');
  Object.assign(req, await auth.authenticate(token)); // req.user, req.session
  if (roles.length && !roles.includes(req.user.role)) throw new ApiError(403, 'Akun ini tidak punya akses ke fitur ini.');
  next();
};

/** Login tidak wajib. Token yang tidak valid dianggap tamu. */
const optionalAuth = async (req, res, next) => {
  const token = bearer(req);
  if (token) {
    await auth.authenticate(token).then((result) => Object.assign(req, result), (err) => {
      if (err.status !== 401) throw err;
    });
  }
  next();
};

module.exports = { requireRole, optionalAuth };
