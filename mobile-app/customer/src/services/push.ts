import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';

/**
 * Meminta izin notifikasi lalu mengirim alamat HP ini ke backend.
 * Tidak berjalan di Expo Go: notifikasi butuh APK hasil build sendiri (lihat docs/PANDUAN_HP.md).
 */
export async function registerPush(save: (token: string) => Promise<void>): Promise<void> {
  const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId;
  if (isRunningInExpoGo() || !projectId) return;
  try {
    const Notifications = await import('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('pesanan', {
        name: 'Pesanan',
        importance: Notifications.AndroidImportance.MAX,
      });
    }
    const { granted } = await Notifications.requestPermissionsAsync();
    if (!granted) return;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await save(data);
  } catch (e) {
    console.warn('Notifikasi belum aktif:', e); // aplikasi tetap bisa dipakai tanpa notifikasi
  }
}
