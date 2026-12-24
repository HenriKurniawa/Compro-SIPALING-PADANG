# Memasang di server

Situs: https://sipalingpadang.skom.my.id, lewat Cloudflare Tunnel. Port di server tidak perlu dibuka ke internet.

## Yang dibutuhkan

- Server Linux dengan [Docker Engine dan Docker Compose](https://docs.docker.com/engine/install/). Build memakai cukup banyak
  memori; bila server punya RAM di bawah 4 GB, tambahkan swap.
- `TUNNEL_TOKEN` dari dosen atau pengelola domain.
- Di Cloudflare, *public hostname* `sipalingpadang.skom.my.id` harus mengarah ke `http://gateway:80`.

## Pertama kali

```bash
git clone https://github.com/HenriKurniawa/Compro-SIPALING-PADANG.git
cd Compro-SIPALING-PADANG
nano .env        # isi satu baris: TUNNEL_TOKEN=token-dari-dosen
./deploy.sh https://sipalingpadang.skom.my.id
```

Skrip membuat `JWT_SECRET` dan password database sendiri, membangun semua aplikasi, lalu menunggu sampai backend siap.
Pilihan akun contoh:

- **y** untuk demo atau penilaian. Akun contoh dibuat, OTP selalu `123456`, pembayaran disimulasikan. Siapa pun bisa masuk.
- **t** untuk dipakai sungguhan. Database mulai kosong. Buat akun Admin dan Korlap lewat perintah di `backend/README.md`.

Untuk pindah dari demo ke sungguhan, database harus dibuat ulang karena akun contoh tidak ikut terhapus.
**Perintah ini menghapus semua isi database:**

```bash
docker compose down
docker volume ls | grep postgres-data     # catat namanya
docker volume rm NAMA_VOLUME
sed -i 's/^DEMO_MODE=.*/DEMO_MODE=false/' .env
./deploy.sh
```

## Memperbarui

```bash
git pull && ./deploy.sh
```

Isi `.env` dan database tetap. Simpan salinan `.env` di tempat aman, karena password database hanya ada di sana.

## Bila situs tidak terbuka

| Gejala | Periksa |
| --- | --- |
| Cloudflare error 1033 | Tunnel tidak tersambung. Pastikan `TUNNEL_TOKEN` terisi, lalu `docker compose logs --tail 30 cloudflared` |
| Error 502 | *Public hostname* di Cloudflare harus `http://gateway:80` |
| Halaman terbuka tetapi login gagal | `docker compose logs --tail 50 backend` |
| Build berhenti dengan `Killed` | Memori habis. Tambah swap lalu jalankan lagi |
