#!/usr/bin/env bash
set -euo pipefail

umask 077
cd "$(dirname "$0")/.."
mkdir -p backups
chmod 700 backups

exec 9>backups/.backup.lock
flock -n 9 || exit 0

backup_file="backups/mutabik-$(date -u +%Y%m%dT%H%M%SZ).dump"
partial_file="${backup_file}.partial"
trap 'rm -f "$partial_file"' EXIT

sudo -n docker compose --env-file .env.production -f compose.production.yaml \
  exec -T postgres pg_dump -U mutabik -d mutabik_prod -Fc > "$partial_file"
test -s "$partial_file"
mv "$partial_file" "$backup_file"
trap - EXIT

printf 'Backup created: %s\n' "$backup_file"
