// Semua pemanggilan data landing page ada di sini.
// Isi VITE_API_URL di file .env untuk memakai backend asli; kosong = data contoh.

const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
export const USE_MOCK = API_URL === '';

export type CartInfo = { id: string; riderName: string };
export type MenuItem = { id: string; name: string; price: number; imageUrl: string };

async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const res = await fetch(API_URL + path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const m = data?.message;
    throw new Error(Array.isArray(m) ? m.join(', ') : m || `Terjadi kesalahan (${res.status})`);
  }
  return data as T;
}

const wait = (ms = 500) => new Promise((r) => setTimeout(r, ms));

const MOCK_MENU: MenuItem[] = [
  { id: 'rendang', name: 'Rendang Sapi', price: 18000, imageUrl: '/menu/rendang.jpg' },
  { id: 'dendeng', name: 'Dendeng Balado', price: 17000, imageUrl: '/menu/dendeng.jpg' },
  { id: 'gulai', name: 'Ayam Gulai', price: 10000, imageUrl: '/menu/gulai.jpg' },
  { id: 'ayampop', name: 'Ayam Pop', price: 10000, imageUrl: '/menu/ayampop.jpg' },
  { id: 'telor', name: 'Telor Balado', price: 7000, imageUrl: '/menu/telor.jpg' },
  { id: 'perkedel', name: 'Perkedel Kentang', price: 5000, imageUrl: '/menu/perkedel.jpg' },
];
const MOCK_CARTS: Record<string, CartInfo> = {
  'GRB-012': { id: 'GRB-012', riderName: 'Budi' },
  'GRB-007': { id: 'GRB-007', riderName: 'Sinta' },
};

export type Role = 'customer' | 'rider' | 'warehouse' | 'korlap';

/** Alamat aplikasi tiap role. Default mengikuti gateway Nginx (satu domain). */
const APP_URLS: Record<Role, string> = {
  customer: import.meta.env.VITE_CUSTOMER_URL || '/customer/',
  rider: import.meta.env.VITE_RIDER_URL || '/rider/',
  warehouse: import.meta.env.VITE_WAREHOUSE_URL || '/warehouse/',
  korlap: import.meta.env.VITE_KORLAP_URL || '/korlap/',
};

/** Akun contoh, hanya ditampilkan bila VITE_DEMO_MODE=true (lihat backend/database/seed.js). */
export const DEMO_PASSWORD = 'naspad2026';
export const DEMO_ACCOUNTS: { label: string; email: string }[] =
  import.meta.env.VITE_DEMO_MODE === 'true'
    ? [
        { label: 'Admin Warehouse', email: 'adminwarehouse@gmail.com' },
        { label: 'Korlap', email: 'korlap@gmail.com' },
        { label: 'Rider', email: 'rider@gmail.com' },
        { label: 'Customer', email: 'customer@gmail.com' },
      ]
    : [];

export const api = {
  /**
   * UC-03 Login semua role. Role ditentukan backend dari akunnya.
   * Mengembalikan alamat aplikasi yang harus dibuka; token dititipkan di `#token=` (tidak pernah terkirim ke server web).
   */
  async login(identifier: string, password: string): Promise<string> {
    if (USE_MOCK) throw new Error('Login dari halaman ini membutuhkan backend. Isi VITE_API_URL terlebih dahulu.');
    const { token, role } = await request<{ token: string; role: Role }>('POST', '/auth/login', { identifier, password });
    return `${APP_URLS[role]}#token=${token}`;
  },

  /** Info gerobak dari tag NFC / QR (?gerobak=GRB-012). */
  async getCart(id: string): Promise<CartInfo | null> {
    if (USE_MOCK) {
      await wait(200);
      return MOCK_CARTS[id.toUpperCase()] ?? null;
    }
    try {
      return await request<CartInfo>('GET', `/public/carts/${encodeURIComponent(id)}`);
    } catch {
      return null;
    }
  },

  /** UC-23 Lihat menu (tanpa login). */
  async getMenu(): Promise<MenuItem[]> {
    if (USE_MOCK) {
      await wait(200);
      return MOCK_MENU;
    }
    const menu = await request<MenuItem[]>('GET', '/public/menu');
    // Menu tanpa foto dari server memakai foto bawaan landing page kalau ada.
    return menu.map((m) => ({ ...m, imageUrl: m.imageUrl || (MOCK_MENU.find((x) => x.id === m.id)?.imageUrl ?? '') }));
  },

  /** UC-01 Daftar: kirim OTP ke WhatsApp. phone format 62812xxxx */
  async requestOtp(input: { name: string; phone: string; cartId?: string }): Promise<void> {
    if (USE_MOCK) {
      await wait(800);
      if (input.phone === '6281111111111') throw new Error('Nomor ini sudah terdaftar. Silakan masuk lewat aplikasi.');
      return;
    }
    await request('POST', '/auth/register/request-otp', input);
  },

  /** UC-02 Verifikasi OTP. Kode demo: 123456 */
  async verifyOtp(phone: string, code: string): Promise<{ registrationToken: string }> {
    if (USE_MOCK) {
      await wait(700);
      if (code !== '123456') throw new Error('Kode OTP salah atau sudah kedaluwarsa.');
      return { registrationToken: 'mock-registration-token' };
    }
    return request('POST', '/auth/register/verify-otp', { phone, code });
  },

  /** UC-01 selesai: buat password akun. */
  async completeRegistration(registrationToken: string, password: string): Promise<void> {
    if (USE_MOCK) {
      await wait(700);
      return;
    }
    await request('POST', '/auth/register/complete', { registrationToken, password });
  },
};

const csNumber = import.meta.env.VITE_CS_WHATSAPP;

/** Tautan yang kosong tidak ditampilkan, supaya pengunjung tidak dibawa ke alamat contoh. */
export const LINKS = {
  playStore: import.meta.env.VITE_PLAY_STORE_URL || '',
  appStore: import.meta.env.VITE_APP_STORE_URL || '',
  webApp: import.meta.env.VITE_CUSTOMER_URL || '/customer/',
  whatsapp: csNumber ? `https://wa.me/${csNumber}` : '',
};
