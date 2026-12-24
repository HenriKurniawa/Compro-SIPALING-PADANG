# Memasang aplikasi Customer dan Rider di HP

| Cara | Cocok untuk | Notifikasi | GPS Rider saat layar mati |
| --- | --- | --- | --- |
| A. Browser HP | Mencoba cepat, tanpa akun apa pun | Tidak | Tidak |
| B. Expo Go | Mencoba tampilan aplikasi asli | Tidak | Tidak |
| C. APK Android | Dipakai sungguhan | Ya | Ya |

> Cara B dan C belum pernah diuji di HP asli. Bundel Android dan konfigurasinya sudah berhasil dibuat, tetapi
> APK, notifikasi, dan GPS latar belakang perlu dicoba di HP sebelum dipakai pelanggan.

## Persiapan: alamat HTTPS

Bila situs sudah online (`docs/PANDUAN_SERVER.md`), pakai `https://sipalingpadang.skom.my.id` dan lewati bagian ini.
Alamat backend untuk aplikasi HP: `https://sipalingpadang.skom.my.id/api`.

HP tidak bisa membuka `localhost` di laptop, dan browser hanya memberi izin GPS di alamat HTTPS. Untuk
mencoba, jalankan backend (lihat `backend/README.md`), pasang
[cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/), lalu:

```bash
cloudflared tunnel --url http://localhost:8080
```

Muncul alamat seperti `https://kata-acak.trycloudflare.com`. Isi di `.env` folder utama:

```env
PUBLIC_API_URL=https://kata-acak.trycloudflare.com/api
```

lalu `docker compose up -d backend`. Tanpa langkah ini, halaman pembayaran simulasi mengarah ke `localhost`.

Alamat ini berubah setiap kali tunnel dinyalakan ulang dan hanya untuk uji coba. **Siapa pun yang tahu alamatnya bisa
masuk dengan akun contoh**, jadi matikan setelah selesai dan jangan isi data asli.

## A. Browser HP

1. Buka alamat tadi di Chrome HP, tekan **Masuk**, pilih akun contoh.
2. Izinkan lokasi. Untuk Rider, tekan **Mulai Bekerja** dan biarkan layar menyala.

## B. Expo Go

1. Pasang Expo Go di HP. Versinya harus mendukung SDK 57.
2. Di `mobile-app/customer` atau `mobile-app/rider`, salin `.env.example` menjadi `.env`, isi:
   ```env
   EXPO_PUBLIC_API_URL=https://kata-acak.trycloudflare.com/api
   ```
3. Jalankan `npm install`, lalu `npx expo start -c`, dan scan kode QR-nya. HP dan laptop harus di WiFi yang sama.

## C. APK Android

Ulangi untuk tiap aplikasi, dari foldernya masing-masing. Pakai alamat HTTPS yang tetap, karena alamat backend
tertanam di dalam APK.

Yang perlu disiapkan:

- Akun [Expo](https://expo.dev) (gratis).
- Kunci **Maps SDK for Android** dari Google Cloud Console. Tanpa ini peta tidak tampil. Google meminta akun penagihan.
- Project [Firebase](https://console.firebase.google.com) untuk notifikasi.

| Aplikasi | Nama package |
| --- | --- |
| Customer | `id.sipaling.customer` |
| Rider | `id.sipaling.rider` |

1. Hubungkan ke akun Expo:
   ```bash
   npm install -g eas-cli
   eas login
   eas init
   ```
   Project ID yang muncul harus ada di `app.json` bagian `expo.extra.eas.projectId`. Bila `eas init` tidak menulisnya sendiri, tambahkan manual.
2. Simpan pengaturan untuk APK uji coba:
   ```bash
   eas env:set preview --name EXPO_PUBLIC_API_URL --value https://ALAMAT/api --visibility plaintext
   eas env:set preview --name GOOGLE_MAPS_API_KEY --value KUNCI --visibility sensitive
   ```
   Untuk Customer, tambahkan juga `EXPO_PUBLIC_CS_WHATSAPP` (format `62812xxxx`). Pada eas-cli versi lama, perintahnya `eas env:create`.
3. Notifikasi:
   - Di Firebase, tambahkan aplikasi Android dengan nama package di atas, unduh `google-services.json`, dan taruh di folder aplikasi.
     File ini harus di-commit supaya ikut terkirim saat build.
   - Di Firebase **Settings > Service accounts**, tekan **Generate new private key**. **File ini rahasia, jangan di-commit.** Simpan di luar folder repo.
   - Jalankan `eas credentials`, pilih Android, lalu Google Service Account, dan unggah kunci itu untuk Push Notifications (FCM V1).
4. Buat APK:
   ```bash
   eas build -p android --profile preview
   ```
   Buka tautan hasilnya di HP untuk memasang. Untuk Play Store, isi pengaturan yang sama di `production` dan pakai `--profile production`.

### Yang perlu dicoba di HP

- Rider: tekan **Mulai Bekerja**, matikan layar beberapa menit, dan pastikan gerobak tetap ada di peta Customer.
  Beberapa merek HP mematikan aplikasi latar belakang; izinkan aplikasi berjalan tanpa batas di pengaturan baterai.
- Pesan dari HP Customer saat aplikasi Rider tertutup, dan pastikan notifikasinya muncul.
- Peta tampil di kedua aplikasi.

## iPhone

Bisa memakai cara A dan B. Memasang aplikasi hasil build di iPhone perlu akun Apple Developer berbayar.
