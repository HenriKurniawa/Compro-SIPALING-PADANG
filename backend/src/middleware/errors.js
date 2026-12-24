const DUPLICATE_MESSAGES = {
  users_role_phone_key: 'Nomor HP ini sudah terdaftar.',
  users_username_key: 'Username ini sudah dipakai.',
  users_email_key: 'Email ini sudah dipakai.',
  users_cart_key: 'ID gerobak ini sudah dipakai rider lain.',
  menu_items_name_key: 'Nama menu ini sudah ada.',
  menu_items_pkey: 'Nama menu ini sudah ada.',
};

const notFound = (req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan.' });

// Express mengenali penangan error dari empat parameternya.
function errorHandler(err, req, res, next) {
  if (err.code === '23505' && DUPLICATE_MESSAGES[err.constraint]) {
    return res.status(409).json({ message: DUPLICATE_MESSAGES[err.constraint] });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Body harus berupa JSON yang valid.' });
  if (err.status >= 400 && err.status < 600) return res.status(err.status).json({ message: err.message });
  console.error(`${req.method} ${req.path}:`, err);
  return res.status(500).json({ message: 'Terjadi kesalahan di server. Coba lagi.' });
}

module.exports = { notFound, errorHandler };
