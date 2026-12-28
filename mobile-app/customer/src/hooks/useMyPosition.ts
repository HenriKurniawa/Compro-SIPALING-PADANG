import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import { USE_MOCK } from '../api';
import { DEMO_POSITION } from '../api/mockApi';
import type { LatLng } from '../types';

const GPS_TIMEOUT_MS = 5000;

function getWebPosition(timeoutMs: number): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation unavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (err) => reject(err),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 60000 },
    );
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('GPS timeout')), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * Posisi pengguna untuk mencari gerobak terdekat (radius 1,5 km).
 * Mode demo selalu memakai posisi contoh supaya gerobak contoh terlihat.
 * Pada web/iOS Safari, jika GPS lambat atau ditolak, fallback ke DEMO_POSITION setelah 5 detik agar peta tidak muter terus.
 */
export function useMyPosition() {
  const [pos, setPos] = useState<LatLng | null>(USE_MOCK ? DEMO_POSITION : null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (USE_MOCK) return;
    let alive = true;

    (async () => {
      if (Platform.OS === 'web') {
        const coords = await getWebPosition(GPS_TIMEOUT_MS);
        if (alive) setPos(coords);
        return;
      }

      const { status } = await withTimeout(Location.requestForegroundPermissionsAsync(), GPS_TIMEOUT_MS);
      if (status !== 'granted') {
        if (alive) {
          setDenied(true);
          setPos(DEMO_POSITION);
        }
        return;
      }
      const p = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        GPS_TIMEOUT_MS,
      );
      if (alive) setPos({ lat: p.coords.latitude, lng: p.coords.longitude });
    })().catch(() => {
      if (alive) {
        setDenied(true);
        setPos(DEMO_POSITION);
      }
    });

    return () => {
      alive = false;
    };
  }, []);

  return { pos, denied };
}
