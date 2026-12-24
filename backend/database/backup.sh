#!/bin/sh
# Backup database tiap 24 jam. Cara memulihkan ada di backend/README.md.
set -u
umask 077

while true; do
  file="/backups/sipaling-$(date +%Y%m%d-%H%M%S).dump"
  # Ditulis ke .tmp dulu supaya backup yang gagal di tengah jalan tidak dikira utuh.
  if pg_dump --format=custom --file="$file.tmp" && pg_restore --list "$file.tmp" >/dev/null; then
    mv "$file.tmp" "$file"
    echo "Backup selesai: $file"
    find /backups -name 'sipaling-*.dump' -mtime +"$BACKUP_KEEP_DAYS" -delete
    sleep 86400
  else
    rm -f "$file.tmp"
    echo "Backup gagal, dicoba lagi 5 menit lagi" >&2
    sleep 300
  fi
done
