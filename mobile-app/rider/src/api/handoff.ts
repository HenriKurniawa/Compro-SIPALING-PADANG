import { Platform } from 'react-native';

/**
 * Khusus versi web: token dari login di landing page, dikirim lewat `#token=...`.
 * Dibaca sekali saat aplikasi dibuka lalu dihapus dari alamat supaya tidak tersimpan di riwayat browser.
 */
export const handoffToken = (() => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const token = /^#token=([\w.-]+)$/.exec(window.location.hash)?.[1] ?? null;
  if (token) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return token;
})();
