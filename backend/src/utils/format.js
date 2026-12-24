/** 0812…, +62 812…, 812… -> 62812… */
function normalizePhone(input) {
  const digits = String(input ?? '').replace(/\D/g, '');
  if (digits.startsWith('62')) return digits;
  return `62${digits.replace(/^0/, '')}`;
}

const isPhone = (phone) => /^628\d{7,12}$/.test(phone);

const code = (prefix, number, width = 4) => `${prefix}-${String(number).padStart(width, '0')}`;

const rupiah = (n) => `Rp${n.toLocaleString('id-ID')}`;

/** Tanggal (YYYY-MM-DD) dan jam (HH:mm) menurut WIB. */
const wib = (date) => {
  const [day, time] = new Date(date).toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' }).split(' ');
  return { date: day, time: time.slice(0, 5) };
};

/** Jarak dua titik dalam kilometer (haversine). */
function distanceKm(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const round2 = (n) => Math.round(n * 100) / 100;

module.exports = { normalizePhone, isPhone, code, rupiah, wib, distanceKm, round2 };
