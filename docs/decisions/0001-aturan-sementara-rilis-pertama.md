# 0001: Aturan sementara rilis pertama

- Tanggal: 24 Desember 2026
- Status: **Proposed**, menunggu persetujuan tim, kecuali baris 1 dan 2 yang sudah **Accepted**
- Konteks: README bab 18 mencatat perbedaan SRS dan SDD serta hal yang belum ditetapkan. Pemilik repo mengizinkan
  aturan sementara supaya aplikasi bisa dijalankan. Semuanya masih bisa diubah.
- Disetujui oleh: baris 1 dan 2 oleh pemilik repo, 24 Desember 2026. Lainnya belum.

| No. README | Topik | Yang dipakai sekarang | Alasan |
| --- | --- | --- | --- |
| 1, 2 | Regional Manager dan pembagian rute | Tidak dibuat | Mengikuti empat role SDD |
| 3 | Pemesanan WhatsApp | Pesan di aplikasi, WhatsApp untuk konfirmasi pembayaran | SDD |
| 4, 5 | Poin | 1 transaksi selesai = 1 poin, pendaftaran tidak memberi poin | SDD dan FR-POI-01 |
| 6 | Penukaran reward | Customer memilih lauk gratis sebelum membayar, satu nasi ikut gratis bila dipesan. Kembali bila pesanan batal | README 6.6 |
| 7 | Masa berlaku reward | Tidak kedaluwarsa | Belum ada aturan |
| 8 | Pencatatan item gratis | Harga asli disimpan, potongan dicatat terpisah, setoran memakai total setelah potongan | Uang yang disetor cocok dengan yang diterima |
| 9 | Batas waktu GPS | 60 detik | Enam kali jeda pengiriman |
| 10 | Stok | Tidak berkurang otomatis, Rider memperbaruinya sendiri | SDD, UC-35 |
| 11 | Stok cabang | Kertajaya dan Darmo dipisah | Asumsi SDD |
| 12 | Lupa password | Customer lewat OTP, Rider lewat Admin Warehouse, Admin dan Korlap lewat terminal | Ada di mockup |
| 13 | Ekspor laporan | Tidak dibuat | SDD: tidak diminta mitra |
| 14 | Pembayaran | QRIS atau tunai, diperiksa manual oleh Rider | SDD |
| 15 | Skema database | Lihat `docs/data/README.md` | Gambar skema SDD tidak ada di repo |
