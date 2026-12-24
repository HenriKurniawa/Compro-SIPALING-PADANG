#!/usr/bin/env bash
# Memasang atau memperbarui semua aplikasi di server. Aman dijalankan berulang kali.
# Pertama kali:  ./deploy.sh https://domain-kamu
# Berikutnya:    git pull && ./deploy.sh
set -euo pipefail
cd "$(dirname "$0")"

get() { sed -n "s/^$1=//p" .env | tail -n 1; }
set_value() { # nilai lama di .env diganti, baris lain tidak disentuh
  local tmp
  tmp=$(mktemp .env.XXXXXX)
  awk -v key="$1" -F= '$1 != key' .env > "$tmp"
  printf '%s=%s\n' "$1" "$2" >> "$tmp"
  mv "$tmp" .env
}
random() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }

command -v docker >/dev/null || { echo "Docker belum terpasang: https://docs.docker.com/engine/install/" >&2; exit 1; }
docker compose version >/dev/null || { echo "Plugin Docker Compose belum terpasang." >&2; exit 1; }

umask 077
touch .env
chmod 600 .env

if [ -n "${1:-}" ]; then
  [[ "$1" =~ ^https?://[^/]+/?$ ]] || { echo "Tulis alamat lengkap tanpa folder, mis. https://domain-kamu" >&2; exit 1; }
  set_value PUBLIC_API_URL "${1%/}/api"
fi
[ -n "$(get PUBLIC_API_URL)" ] || { echo "Jalankan dengan alamat situs: ./deploy.sh https://domain-kamu" >&2; exit 1; }

[ -n "$(get JWT_SECRET)" ] || set_value JWT_SECRET "$(random)"
if [ -z "$(get POSTGRES_PASSWORD)" ]; then
  # Password hanya berlaku saat database dibuat, jadi database lama tetap memakai password bawaan.
  project=$(docker compose config --format json | sed -n 's/^  "name": "\(.*\)",$/\1/p')
  if docker volume inspect "${project}_postgres-data" >/dev/null 2>&1; then
    set_value POSTGRES_PASSWORD sipaling
  else
    set_value POSTGRES_PASSWORD "$(random)"
  fi
fi
if [ -z "$(get DEMO_MODE)" ]; then
  answer=""
  [ -t 0 ] && read -rp "Isi akun contoh untuk demo? Passwordnya diketahui umum. (y/t) " answer
  case "$answer" in y | Y) set_value DEMO_MODE true ;; *) set_value DEMO_MODE false ;; esac
fi

services=(gateway backup)
if [ -n "$(get TUNNEL_TOKEN)" ]; then
  services+=(cloudflared)
else
  echo "TUNNEL_TOKEN di .env masih kosong, jadi Cloudflare Tunnel tidak dinyalakan."
fi

# Satu per satu supaya server kecil tidak kehabisan memori
export COMPOSE_PARALLEL_LIMIT=1
docker compose build
docker compose up -d --no-build "${services[@]}"

echo "Menunggu aplikasi siap..."
for _ in $(seq 60); do
  if docker compose exec -T gateway wget -qO- http://127.0.0.1/api/health >/dev/null 2>&1; then
    site=$(get PUBLIC_API_URL)
    echo "Selesai. Buka ${site%/api}"
    [ "$(get DEMO_MODE)" != true ] || echo "PERHATIAN: DEMO_MODE aktif. Jangan isi data pelanggan asli."
    exit 0
  fi
  sleep 2
done
echo "Backend belum menjawab. Log terakhir:" >&2
docker compose logs --tail 40 backend >&2
exit 1
