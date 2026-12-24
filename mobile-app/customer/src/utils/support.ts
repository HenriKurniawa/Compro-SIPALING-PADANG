/** Nomor WhatsApp CS, format 62812xxxx. Bila kosong, tombol CS tidak ditampilkan. */
const CS_NUMBER = process.env.EXPO_PUBLIC_CS_WHATSAPP;

export const csWhatsApp = (message: string) =>
  CS_NUMBER ? `https://wa.me/${CS_NUMBER}?text=${encodeURIComponent(message)}` : null;
