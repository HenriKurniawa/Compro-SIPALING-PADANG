import AsyncStorage from '@react-native-async-storage/async-storage';
import { isRunningInExpoGo } from 'expo';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { ApiError, USE_MOCK, getAuthToken, request, setAuthToken } from '../api/client';

const TASK = 'sipaling-lokasi-rider';
const INTERVAL_MS = 10000;
let lastSentAt = 0;

/**
 * Dijalankan sistem HP setiap ada posisi baru, juga saat layar mati (SDD 8.2).
 * Harus didaftarkan saat aplikasi dimuat, karena itu file ini diimpor dari index.ts.
 */
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  const pos = data?.locations?.at(-1);
  // iPhone bisa mengirim posisi tiap detik, padahal backend cukup tiap 10 detik.
  if (error || !pos || Date.now() - lastSentAt < INTERVAL_MS - 1000) return;
  lastSentAt = Date.now();
  try {
    if (!getAuthToken()) {
      // Aplikasi sudah ditutup dan hanya tugas ini yang berjalan: ambil sesi dari penyimpanan.
      const session = JSON.parse((await AsyncStorage.getItem('@session_rider')) ?? 'null');
      if (!session?.token) return await stopBackgroundLocation();
      setAuthToken(session.token);
    }
    await request('POST', '/riders/me/location', { lat: pos.coords.latitude, lng: pos.coords.longitude });
  } catch (e) {
    // Sesi berakhir atau rider sudah berhenti bekerja: jangan terus melacak lokasinya.
    if (e instanceof ApiError && (e.status === 401 || e.status === 409)) await stopBackgroundLocation();
  }
});

/** false = tidak didukung (mis. Expo Go), jadi lokasi hanya dikirim selama aplikasi terbuka. */
export async function startBackgroundLocation(): Promise<boolean> {
  if (USE_MOCK || isRunningInExpoGo()) return false;
  try {
    await Location.startLocationUpdatesAsync(TASK, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: INTERVAL_MS,
      distanceInterval: 0,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Sedang bekerja',
        notificationBody: 'Lokasi gerobakmu tampil di peta. Tekan Berhenti di aplikasi untuk mematikan.',
        notificationColor: '#922D20',
      },
    });
    return true;
  } catch (e) {
    console.warn('Lokasi latar belakang tidak aktif:', e);
    return false;
  }
}

export async function stopBackgroundLocation(): Promise<void> {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
  } catch {
    // Expo Go tidak punya tugas latar belakang.
  }
}
