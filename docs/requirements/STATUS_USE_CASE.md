# Status 35 Use Case

Diperiksa 24 Desember 2026 terhadap daftar use case di README bab 7. Detail use case di SDD belum dicocokkan karena
dokumennya tidak ada di repo.

**B** = dicoba di browser lewat Docker Compose. **T** = diperiksa tes otomatis backend, layarnya belum dicoba khusus.

| ID | Use case | Aktor | Tempat di aplikasi | Pengujian |
| --- | --- | --- | --- | --- |
| UC-01 | Daftar akun | Customer | Landing page, aplikasi Customer | B |
| UC-02 | Verifikasi OTP | Customer | Landing page, aplikasi Customer | B, OTP simulasi |
| UC-03 | Login | Semua role | Landing page dan tiap aplikasi | B |
| UC-04 | Logout | Semua role | Tiap aplikasi | T |
| UC-05 | Kelola profil | Customer | Akun, Ubah profil, Ubah password | B |
| UC-06 | Hapus akun | Customer | Akun | B |
| UC-07 | Kebijakan Privasi dan CS | Customer | Akun, pendaftaran, landing page | B, tombol CS menunggu nomor asli |
| UC-08 | Kelola menu dan stok masuk | Warehouse | Menu & Harga, Stok Masuk | B |
| UC-09 | Alokasi stok ke Rider | Warehouse | Stok Keluar | B |
| UC-10 | Riwayat stok | Warehouse | Stok Masuk, Stok Keluar, tombol Stok di Rider & Gerobak | B |
| UC-11 | Laporan setoran | Warehouse | Laporan Setoran | B |
| UC-12 | Daftarkan Rider | Warehouse | Rider & Gerobak | B |
| UC-13 | Pantau posisi Rider | Korlap | Peta Rider | B, gambar peta dasar tidak termuat di jaringan uji |
| UC-14 | Data dan status Rider | Korlap | Peta Rider, kartu detail | B |
| UC-15 | Mulai dan akhiri bekerja | Rider | Pesanan Online | B, GPS layar mati belum diuji di HP |
| UC-16 | Pesanan offline | Rider | Pesanan Offline | B |
| UC-17 | Terima atau tolak pesanan | Rider | Pesanan Online | B untuk terima, T untuk tolak |
| UC-18 | Antarkan pesanan | Rider | Antar Pesanan | B |
| UC-19 | Konfirmasi pesanan diterima | Rider | Antar Pesanan | B |
| UC-20 | Konfirmasi pembayaran online | Rider | Pesanan Online | B |
| UC-21 | Riwayat pembelian | Rider | Riwayat & Setoran | B |
| UC-22 | Laporan setoran | Rider | Riwayat & Setoran | B |
| UC-23 | Lihat menu | Guest, Customer | Landing page, Detail Menu | B |
| UC-24 | Lihat gerobak aktif | Customer | Beranda | B |
| UC-25 | Pesan Pick Up | Customer | Checkout | B |
| UC-26 | Pesan Call Rider | Customer | Checkout | B |
| UC-27 | Konfirmasi pesanan WhatsApp | Customer | Lacak Pesanan | B dengan simulasi, WhatsApp asli belum |
| UC-28 | Lacak pesanan dan Rider | Customer | Lacak Pesanan | B, peta asli hanya tampil di HP |
| UC-29 | Riwayat pesanan | Customer | Riwayat | B |
| UC-30 | Progres loyalitas | Customer | Cek Poin | B |
| UC-31 | Gunakan reward | Customer | Lacak Pesanan, Pesanan Offline | B |
| UC-32 | Landing page dari NFC/QR | Guest | Tombol QR di Rider & Gerobak, landing page | B, tag NFC fisik belum |
| UC-33 | Arahkan ke unduh aplikasi | Customer | Landing page | Ke versi web, tautan toko menunggu aplikasi terbit |
| UC-34 | Kaitkan member pada pesanan offline | Rider | Pesanan Offline | B |
| UC-35 | Perbarui stok gerobak | Rider | Stok Gerobak | T |

Belum ada satu pun yang diuji di HP asli.

## Uji beban

500 pengguna bersamaan (450 Customer, 50 Rider) selama 40 detik, dengan jeda permintaan seperti aplikasi, 100 ribu pesanan
lama di database, dan backend, PostgreSQL, serta Redis di satu komputer. Nginx dan internet tidak ikut diukur.

| Permintaan | Jumlah | p95 | Paling lambat |
| --- | --- | --- | --- |
| Lacak pesanan | 4.500 | 7 ms | 89 ms |
| Gerobak dan stok di sekitar | 2.250 | 9 ms | 131 ms |
| Riwayat pesanan | 900 | 6 ms | 34 ms |
| Daftar pesanan Rider | 250 | 7 ms | 88 ms |

Tidak ada permintaan yang gagal. Target README bab 14 adalah maksimal 2 detik. Ulangi di server asli sebelum rilis.

## Di luar 35 use case

Pembagian rute (FR-KRP-01) dan Regional Manager (FR-MGR-01, FR-MGR-02) ada di SRS tetapi tidak di SDD, dan belum dibuat.
