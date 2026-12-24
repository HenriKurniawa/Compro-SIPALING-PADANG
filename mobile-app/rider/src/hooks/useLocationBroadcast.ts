import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import { api } from '../api';
import { startBackgroundLocation, stopBackgroundLocation } from '../services/backgroundLocation';

const INTERVAL_MS = 10000;

function broadcast(pos: Location.LocationObject) {
  // Gagal kirim sesekali tidak apa-apa; posisi berikutnya akan dicoba lagi.
  try {
    api.sendLocation({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      recordedAt: new Date(pos.timestamp).toISOString(),
    });
  } catch {}
}

/**
 * Selama rider "Sedang bekerja", kirim posisi GPS ke backend ±10 detik sekali (FR-RDR-01).
 * Di APK hasil build, lokasi tetap terkirim saat layar mati. Di Expo Go dan browser hanya saat aplikasi terbuka.
 */
export function useLocationBroadcast(working: boolean) {
  const [permissionDenied, setPermissionDenied] = useState(false);

  useEffect(() => {
    if (!working) return;
    let sub: Location.LocationSubscription | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;

    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      if (status !== 'granted') {
        setPermissionDenied(true);
        return;
      }
      setPermissionDenied(false);
      if (Platform.OS === 'web') {
        // Browser hanya mengabari saat posisi berubah, jadi gerobak yang diam akan dianggap
        // kehilangan GPS. Karena itu di web posisinya dibaca ulang tiap 10 detik.
        const poll = () => Location.getCurrentPositionAsync().then((pos) => !cancelled && broadcast(pos), () => {});
        poll();
        timer = setInterval(poll, INTERVAL_MS);
        return;
      }
      const background = await startBackgroundLocation();
      if (cancelled) return stopBackgroundLocation();
      if (background) return;
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: INTERVAL_MS, distanceInterval: 0 },
        broadcast,
      );
      if (cancelled) sub.remove();
    })();

    return () => {
      cancelled = true;
      clearInterval(timer);
      sub?.remove();
      void stopBackgroundLocation();
    };
  }, [working]);

  return { permissionDenied };
}
