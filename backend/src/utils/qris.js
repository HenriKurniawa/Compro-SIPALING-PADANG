// Mengubah QRIS statis milik mitra menjadi QRIS dinamis yang nominalnya sudah terisi (format EMV TLV).

function crc16(text) {
  let crc = 0xffff;
  for (const byte of Buffer.from(text)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function parse(payload) {
  const fields = [];
  for (let i = 0; i < payload.length; ) {
    const length = Number(payload.slice(i + 2, i + 4));
    const value = payload.slice(i + 4, i + 4 + length);
    if (!Number.isInteger(length) || value.length !== length) throw new Error('QRIS_STATIC_PAYLOAD tidak valid.');
    fields.push([payload.slice(i, i + 2), value]);
    i += 4 + length;
  }
  return fields;
}

function dynamicQris(staticPayload, amount) {
  const fields = parse(staticPayload.trim()).filter(([tag]) => !['01', '54', '63'].includes(tag));
  fields.push(['01', '12'], ['54', String(amount)]);
  fields.sort(([a], [b]) => a.localeCompare(b));
  const body = fields.map(([tag, value]) => tag + String(value.length).padStart(2, '0') + value).join('');
  return `${body}6304${crc16(`${body}6304`)}`;
}

module.exports = { dynamicQris, crc16 };
