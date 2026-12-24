const { z } = require('zod');
const { ApiError } = require('./errors');
const { normalizePhone, isPhone } = require('./format');

function validate(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new ApiError(400, [...new Set(result.error.issues.map((issue) => issue.message))].join(' '));
  }
  return result.data;
}

const text = (label, { min = 1, max = 200 } = {}) =>
  z
    .string(`${label} wajib diisi.`)
    .trim()
    .min(min, min > 1 ? `${label} minimal ${min} karakter.` : `${label} wajib diisi.`)
    .max(max, `${label} maksimal ${max} karakter.`);

const optionalText = (label, max = 300) =>
  z
    .string(`${label} harus berupa teks.`)
    .trim()
    .max(max, `${label} maksimal ${max} karakter.`)
    .nullish()
    .transform((v) => v || null);

const phone = z
  .string('Nomor WhatsApp wajib diisi.')
  .transform(normalizePhone)
  .refine(isPhone, 'Nomor WhatsApp tidak valid.');

// Bcrypt hanya membaca 72 byte pertama.
const newPassword = z
  .string('Password wajib diisi.')
  .min(8, 'Password minimal 8 karakter.')
  .refine((v) => Buffer.byteLength(v) <= 72, 'Password terlalu panjang.');

const password = z.string('Password wajib diisi.').min(1, 'Password wajib diisi.').max(200, 'Password terlalu panjang.');

const coordinate = (cast = false) => {
  const number = cast ? z.coerce.number('Lokasi tidak valid.') : z.number('Lokasi tidak valid.');
  return z.object(
    {
      lat: number.min(-90, 'Lokasi tidak valid.').max(90, 'Lokasi tidak valid.'),
      lng: number.min(-180, 'Lokasi tidak valid.').max(180, 'Lokasi tidak valid.'),
    },
    'Lokasi tidak valid.',
  );
};

const integer = (label, min, max = 1_000_000) =>
  z
    .number(`${label} harus berupa angka.`)
    .int(`${label} harus bilangan bulat.`)
    .min(min, `${label} minimal ${min}.`)
    .max(max, `${label} terlalu besar.`);

const date = z.iso.date('Tanggal harus berformat YYYY-MM-DD.');

const uniqueBy = (key) => (items) => new Set(items.map((i) => i[key])).size === items.length;

const orderItems = z
  .array(z.object({ menuId: text('Menu'), qty: integer('Jumlah', 1, 1000) }), 'Pilih minimal satu menu.')
  .min(1, 'Pilih minimal satu menu.')
  .refine(uniqueBy('menuId'), 'Menu yang sama tidak boleh ditulis dua kali.');

module.exports = {
  z, validate, text, optionalText, phone, newPassword, password, coordinate, integer, date, uniqueBy, orderItems,
};
