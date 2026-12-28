const crypto = require('node:crypto');
const config = require('../config');
const { query } = require('../config/db');

const wa = config.whatsapp;

/** Mengirim pesan lewat WhatsApp Cloud API (Meta). */
async function send(message) {
  const res = await fetch(`https://graph.facebook.com/${wa.apiVersion}/${wa.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${wa.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...message }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`WhatsApp API ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

/** Mengirim pesan teks lewat Fonnte (WA Gateway pihak ketiga). */
async function sendFonnte(phone, message) {
  const res = await fetch(wa.fonnteUrl, {
    method: 'POST',
    headers: { Authorization: wa.fonnteToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: phone, message }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.status) {
    throw new Error(`Fonnte ${res.status}: ${data?.reason ?? JSON.stringify(data)?.slice(0, 300)}`);
  }
}

async function sendOtp(phone, otp) {
  if (wa.enabled) {
    const parameters = [{ type: 'text', text: otp }];
    await send({
      to: phone,
      type: 'template',
      template: {
        name: wa.otpTemplate,
        language: { code: wa.otpTemplateLang },
        components: [
          { type: 'body', parameters },
          { type: 'button', sub_type: 'url', index: '0', parameters },
        ],
      },
    });
  } else if (wa.fonnteEnabled) {
    await sendFonnte(
      phone,
      `Kode OTP SiPaling NasPad kamu: *${otp}*\n\nBerlaku 5 menit. Jangan bagikan kode ini ke siapa pun.`,
    );
  } else {
    console.log(`[WhatsApp belum diatur] OTP untuk ${phone}: ${otp}`);
  }
  await query(`INSERT INTO whatsapp_logs (direction, phone, kind) VALUES ('keluar', $1, 'otp')`, [phone]);
}

/** Pesan bebas. Hanya terkirim dalam 24 jam sejak chat terakhir pelanggan, jadi kegagalan tidak menghentikan pesanan. */
async function sendText(phone, content, orderId = null) {
  try {
    if (wa.enabled) await send({ to: phone, type: 'text', text: { body: content } });
    else if (wa.fonnteEnabled) await sendFonnte(phone, content);
    else console.log(`[WhatsApp belum diatur] Pesan untuk ${phone}: ${content}`);
    await query(
      `INSERT INTO whatsapp_logs (direction, phone, kind, content, order_id) VALUES ('keluar', $1, 'chatbot', $2, $3)`,
      [phone, content, orderId],
    );
  } catch (err) {
    console.error('Gagal mengirim pesan WhatsApp:', err.message);
  }
}

function validSignature(rawBody, header) {
  if (!wa.appSecret || !rawBody || !header) return false;
  const expected = Buffer.from(`sha256=${crypto.createHmac('sha256', wa.appSecret).update(rawBody).digest('hex')}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/** Mengambil pesan teks dari payload webhook Meta. */
const parseInbound = (body) =>
  (body?.entry ?? [])
    .flatMap((entry) => entry.changes ?? [])
    .flatMap((change) => change.value?.messages ?? [])
    .filter((message) => message.type === 'text' && message.id && message.from)
    .map((message) => ({ id: message.id, phone: message.from, text: message.text?.body ?? '' }));

module.exports = { sendOtp, sendText, validSignature, parseInbound };
