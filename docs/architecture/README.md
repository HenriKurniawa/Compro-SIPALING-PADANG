# Architecture

Status: menggambarkan kode yang berjalan, belum disahkan tim. Keputusan yang masih sementara ada di `docs/decisions/`.

```mermaid
flowchart LR
  U[Browser dan aplikasi HP] --> N[Nginx gateway]
  N --> L[Landing page]
  N --> W[Admin Warehouse]
  N --> K[Korlap]
  N --> M[Customer dan Rider versi web]
  N -->|/api dan WebSocket| B[Backend Express]
  B --> P[(PostgreSQL)]
  B --> R[(Redis: posisi GPS, sesi, batas percobaan)]
  B --> WA[WhatsApp Cloud API]
  B --> E[Expo Push]
  P --> BK[Backup harian]
```

- Aplikasi web memakai React dan Vite, aplikasi HP memakai React Native dan Expo. Semua aturan bisnis ada di backend.
- Login memakai JWT, password memakai bcrypt, dan setiap endpoint memeriksa role.
- Konfigurasi lewat `.env`, contohnya di `.env.example`. Semua layanan dijalankan dengan `docker-compose.yml`.
- Tes otomatis ada di `.github/workflows/ci.yml`.
