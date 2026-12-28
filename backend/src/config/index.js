const path = require('node:path');

try {
  process.loadEnvFile(path.join(__dirname, '../../.env'));
} catch {
  // Tanpa file .env: pakai environment dari shell / Docker.
}

const env = process.env;
const production = env.NODE_ENV === 'production';
const int = (name, fallback) => {
  const value = env[name] ? Number(env[name]) : fallback;
  if (!Number.isFinite(value)) throw new Error(`${name} harus berupa angka.`);
  return value;
};

const config = {
  port: int('PORT', 4000),
  databaseUrl: env.DATABASE_URL || 'postgres://sipaling:sipaling@localhost:5432/sipaling',
  redisUrl: env.REDIS_URL || '',
  jwtSecret: env.JWT_SECRET || (production ? '' : 'rahasia-khusus-development'),
  jwtExpiresIn: env.JWT_EXPIRES_IN || '7d',
  corsOrigins: (env.CORS_ORIGINS || '*').split(',').map((s) => s.trim()),
  // Mode demo: OTP selalu 123456 dan ada endpoint simulasi chat WhatsApp. Jangan dipakai dengan data pelanggan asli.
  demoMode: env.DEMO_MODE === 'true',
  // Alamat publik API, dipakai untuk tautan simulasi pembayaran di mode demo.
  publicApiUrl: (env.PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, ''),

  minOrderAntar: int('MIN_ORDER_ANTAR', 25000),
  radiusKm: int('RADIUS_KM', 1.5),
  gpsStaleSeconds: int('GPS_STALE_SECONDS', 60),
  orderResponseMinutes: int('ORDER_RESPONSE_MINUTES', 10),
  orderPaymentMinutes: int('ORDER_PAYMENT_MINUTES', 60),
  otpHourlyLimit: int('OTP_HOURLY_LIMIT', 200),

  push: {
    url: env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push/send',
    accessToken: env.EXPO_ACCESS_TOKEN || '',
  },
  qrisStaticPayload: env.QRIS_STATIC_PAYLOAD || '',
  whatsapp: {
    token: env.WHATSAPP_TOKEN || '',
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
    appSecret: env.WHATSAPP_APP_SECRET || '',
    verifyToken: env.WHATSAPP_VERIFY_TOKEN || '',
    apiVersion: env.WHATSAPP_API_VERSION || 'v25.0',
    otpTemplate: env.WHATSAPP_OTP_TEMPLATE || 'verification_code',
    otpTemplateLang: env.WHATSAPP_OTP_TEMPLATE_LANG || 'id',
    number: env.WHATSAPP_NUMBER || '6281100000000',
    fonnteToken: env.FONNTE_TOKEN || '',
    fonnteUrl: env.FONNTE_API_URL || 'https://api.fonnte.com/send',
  },
};

config.whatsapp.enabled = Boolean(config.whatsapp.token && config.whatsapp.phoneNumberId);
config.whatsapp.fonnteEnabled = Boolean(config.whatsapp.fonnteToken);

if (config.jwtSecret.length < 32 && production) {
  throw new Error('JWT_SECRET wajib diisi minimal 32 karakter. Buat dengan: openssl rand -hex 32');
}
if (config.whatsapp.enabled && !config.whatsapp.appSecret) {
  throw new Error('WHATSAPP_APP_SECRET wajib diisi supaya webhook bisa diverifikasi.');
}

module.exports = config;
