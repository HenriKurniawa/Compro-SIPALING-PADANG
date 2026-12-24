# Backend SiPaling NasPad

REST API + WebSocket untuk landing page, Admin Warehouse, Korlap, aplikasi Rider, dan aplikasi Customer.
Node.js 22, Express 5, PostgreSQL 16, Redis 7.

## Menjalankan dengan Docker

Dari folder utama repo:

```bash
cp .env.example .env          # lalu isi JWT_SECRET (openssl rand -hex 32)
docker compose up -d --build gateway
```

Buka http://localhost:8080. Menyebut `gateway` membuat `cloudflared` tidak ikut jalan. Untuk server
dengan `TUNNEL_TOKEN`, pakai `docker compose up -d --build`.

| Alamat | Isi |
| --- | --- |
| `/` | Landing page, tombol **Masuk** untuk semua role |
| `/warehouse/`, `/korlap/`, `/rider/`, `/customer/` | Aplikasi tiap role |
| `/api/docs` | Dokumentasi semua endpoint (Swagger), dibuat otomatis dari kode |

Migrasi database berjalan otomatis setiap backend menyala. Browser hanya memberi akses GPS di
`localhost` atau alamat HTTPS.

## Akun contoh

Dibuat otomatis bila `DEMO_MODE=true` dan database masih kosong. Password semuanya `naspad2026`.

| Role | Email |
| --- | --- |
| Admin Warehouse (Kertajaya) | `adminwarehouse@gmail.com` |
| Korlap (Kertajaya) | `korlap@gmail.com` |
| Rider (GRB-012) | `rider@gmail.com` |
| Customer | `customer@gmail.com` |

> **Password ini tertulis di repo.** Dengan `DEMO_MODE=true`, siapa pun bisa masuk, OTP selalu `123456`,
> dan pembayaran WhatsApp hanya simulasi. Sebelum memakai data asli, ubah ke `false`, lalu mulai dengan
> database baru karena akun contoh yang sudah dibuat tidak ikut terhapus.

Akun Admin Warehouse dan Korlap asli dibuat lewat terminal, Rider oleh Admin Warehouse
(halaman **Rider & Gerobak**), Customer mendaftar sendiri:

```bash
docker compose exec -e USER_PASSWORD='...' backend npm run user:create -- \
  --role korlap --name "Ari" --username ari --email ari@contoh.id --branch Darmo
```

## Mencoba alur pesanan

1. Masuk sebagai Rider di satu jendela, tekan **Mulai Bekerja**, izinkan lokasi.
2. Masuk sebagai Customer di jendela lain (mis. mode samaran), pilih gerobak, pesan.
3. Rider menekan **Terima**, Customer menekan **Pesan via WA** dan memilih QRIS atau tunai di halaman simulasi.
4. Rider menekan **Pembayaran Valid**, lalu **Sudah Diambil** atau **Antarkan**.

## Menjalankan tanpa Docker

Butuh PostgreSQL. Redis opsional untuk development.

```bash
cd backend
cp .env.example .env          # isi JWT_SECRET dan DATABASE_URL
npm ci
npm run dev                   # http://localhost:4000
npm test                      # perlu database kosong khusus tes: TEST_DATABASE_URL
```

## Login dari landing page

Landing page memanggil `POST /auth/login` lalu membuka aplikasi sesuai role dengan `#token=...`.
Aplikasi langsung menghapus token dari alamat, memeriksanya lewat `GET /auth/me`, lalu menyimpan sesi.

## Aturan yang dipakai

Beberapa hal belum diputuskan di `docs/requirements/OPEN_QUESTIONS.md`. Sementara ini:

- Pesan antar minimal Rp25.000 dan jarak Customer ke gerobak maksimal 1,5 km.
- Permintaan yang tidak dijawab batal setelah 10 menit, yang tidak dibayar setelah 60 menit.
- Gerobak hilang dari peta Customer bila GPS berhenti mengirim selama 60 detik.
- Stok gerobak diubah manual oleh Rider, tidak berkurang otomatis saat ada pesanan.
- Stok gudang dipisah per cabang (Kertajaya, Darmo).
- 1 transaksi selesai = 1 poin. 10 poin = 1 paket gratis: satu porsi lauk pilihan, ditambah satu nasi bila ikut dipesan.
- Hadiah dipilih Customer di halaman Lacak Pesanan sebelum membayar, dan kembali bila pesanan batal.
- Mendaftar tidak memberi poin.
- Customer bisa memilih menu dulu (alur aplikasi sekarang) atau memanggil Rider dulu lalu memilih menu
  (`POST /orders/requests`, `PUT /orders/:id/items`).

Angka di tiga poin pertama bisa diubah lewat environment, lihat `.env.example`.

## WebSocket

`ws(s)://<host>/api/ws/tracking?token=<token>`, pesan berupa JSON dengan `type`.

- Rider mengirim `location` atau `rider:position` (`lat`, `lng`) tiap 10 detik.
- Customer mengirim `subscribe` (`lat`, `lng`) untuk menerima gerobak di sekitarnya.
- Korlap dan Customer menerima `rider:moved`, `rider:active`, `rider:inactive`.
- Rider menerima `order:requested`, `order:updated`, `stock:allocated`. Customer menerima perubahan pesanannya.

Aplikasi saat ini masih memuat ulang data secara berkala, jadi baru Rider yang memakai WebSocket.
Saat aplikasi Rider di latar belakang, posisi dikirim lewat `POST /riders/me/location`.

## WhatsApp dan QRIS

Tanpa `WHATSAPP_*`, OTP dan pesan hanya ditulis di log backend. Untuk mengaktifkan, siapkan WhatsApp Cloud
API di Meta, isi variabel `WHATSAPP_*`, dan arahkan webhook ke `/api/webhooks/whatsapp`. Template OTP
harus sudah disetujui Meta. Isi `QRIS_STATIC_PAYLOAD` dengan teks kode QRIS milik mitra; bila kosong,
kode yang tampil hanya contoh dan tidak bisa dibayar.

## Lupa password

- Customer: tautan **Lupa password?** di aplikasi, dengan kode OTP WhatsApp.
- Rider: diganti Admin Warehouse di halaman **Rider & Gerobak**.
- Admin Warehouse dan Korlap: lewat terminal.

```bash
docker compose exec -e USER_PASSWORD='...' backend npm run user:create -- --reset --username ari
```

## Notifikasi HP

Dikirim lewat Expo Push. Customer menerima perubahan status pesanan, Rider menerima pesanan baru dan
kiriman stok. Aktif hanya di aplikasi hasil build, lihat `docs/PANDUAN_HP.md`. `EXPO_ACCESS_TOKEN` hanya perlu diisi bila
"Enhanced push security" dinyalakan di akun Expo.

## Backup database

Container `backup` menyimpan salinan database tiap 24 jam di folder `backups/`, dan menghapus yang lebih
lama dari `BACKUP_KEEP_DAYS` hari. Salinan ini ada di server yang sama, jadi pindahkan juga ke tempat lain secara berkala.

Memulihkan ke database baru dulu, supaya data yang sekarang tidak tertimpa:

```bash
docker compose exec backup ls /backups
docker compose exec backup createdb sipaling_pulih
docker compose exec backup pg_restore -d sipaling_pulih /backups/NAMA_FILE.dump
```

Setelah isinya diperiksa, tukar nama databasenya:

```bash
docker compose stop backend
docker compose exec backup psql -d postgres -c 'ALTER DATABASE sipaling RENAME TO sipaling_lama' \
  -c 'ALTER DATABASE sipaling_pulih RENAME TO sipaling'
docker compose start backend
```

## Tes otomatis

`.github/workflows/ci.yml` menjalankan tes backend, build tiga web, serta cek kode dan bundel dua aplikasi HP
di setiap pull request.
