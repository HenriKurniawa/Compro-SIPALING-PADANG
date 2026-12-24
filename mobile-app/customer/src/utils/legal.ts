import { API_BASE_URL, USE_MOCK } from '../api/client';

/** Halaman hukum ada di landing page, satu alamat dengan backend (tanpa akhiran /api). Mode demo tidak punya server. */
const page = (file: string) => (USE_MOCK ? null : `${API_BASE_URL.replace(/\/api$/, '')}/${file}`);

export const PRIVACY_URL = page('kebijakan-privasi.html');
export const TERMS_URL = page('syarat-ketentuan.html');
