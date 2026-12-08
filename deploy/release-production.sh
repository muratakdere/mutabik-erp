#!/usr/bin/env bash
set -euo pipefail

release_sha=${1:-}
if [[ ! "$release_sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Expected a full 40-character lowercase Git commit SHA.' >&2
  exit 2
fi

cd /home/ubuntu/mutabik
test -r .env.production
test -r compose.production.yaml
umask 077
mkdir -p backups
exec 9>backups/.release.lock
flock -n 9 || { echo 'Another release is already running.' >&2; exit 1; }

for key in MUTABIK_API_IMAGE MUTABIK_WEB_IMAGE MUTABIK_MIGRATOR_IMAGE; do
  grep -q "^${key}=" .env.production || { echo "Missing ${key} in .env.production" >&2; exit 1; }
done

compose=(sudo -n docker compose --env-file .env.production -f compose.production.yaml)
"${compose[@]}" config --quiet

available_kib=$(df -Pk . | awk 'NR == 2 { print $4 }')
if (( available_kib < 6 * 1024 * 1024 )); then
  echo 'Less than 6 GiB free on the deployment disk; review old images before releasing.' >&2
  exit 1
fi

owner=muratakdere
api_image="ghcr.io/${owner}/mutabik-api:${release_sha}"
web_image="ghcr.io/${owner}/mutabik-web:${release_sha}"
migrator_image="ghcr.io/${owner}/mutabik-api-migrator:${release_sha}"

# Download before stopping the current application. The current images remain available for rollback.
sudo -n docker pull "$api_image"
sudo -n docker pull "$web_image"
sudo -n docker pull "$migrator_image"
available_kib=$(df -Pk . | awk 'NR == 2 { print $4 }')
if (( available_kib < 3 * 1024 * 1024 )); then
  echo 'Less than 3 GiB free after pulling images; release cancelled before changing the application.' >&2
  exit 1
fi

rollback_env=$(mktemp .env.production.rollback.XXXXXX)
cp -p .env.production "$rollback_env"
previous_api_image=$(sed -n 's/^MUTABIK_API_IMAGE=//p' "$rollback_env")
previous_web_image=$(sed -n 's/^MUTABIK_WEB_IMAGE=//p' "$rollback_env")
previous_migrator_image=$(sed -n 's/^MUTABIK_MIGRATOR_IMAGE=//p' "$rollback_env")
env_changed=0
app_stopped=0
release_ok=0

finish() {
  result=$?
  trap - EXIT
  if (( release_ok == 0 && (env_changed == 1 || app_stopped == 1) )); then
    echo 'Release failed; restoring previous image tags and attempting to restart the previous application.' >&2
    cp -p "$rollback_env" .env.production
    "${compose[@]}" up -d api web proxy || true
    echo 'Database migrations are not rolled back automatically; inspect the deployment before retrying.' >&2
  fi
  rm -f "$rollback_env"
  exit "$result"
}
trap finish EXIT

# A dump must exist before any schema migration. The backup script rejects empty dumps.
bash deploy/backup-production.sh
if ! find backups -maxdepth 1 -name 'mutabik-*.dump' -newer "$rollback_env" -size +0c -print -quit | grep -q .; then
  echo 'No new non-empty backup was created; release cancelled.' >&2
  exit 1
fi

"${compose[@]}" stop proxy web api
app_stopped=1

env_changed=1
sed -i "s|^MUTABIK_API_IMAGE=.*|MUTABIK_API_IMAGE=${api_image}|" .env.production
sed -i "s|^MUTABIK_WEB_IMAGE=.*|MUTABIK_WEB_IMAGE=${web_image}|" .env.production
sed -i "s|^MUTABIK_MIGRATOR_IMAGE=.*|MUTABIK_MIGRATOR_IMAGE=${migrator_image}|" .env.production
"${compose[@]}" config --quiet

"${compose[@]}" run --rm migrator
"${compose[@]}" up -d api web proxy

healthy=0
for attempt in {1..24}; do
  if curl --fail --silent --show-error --max-time 5 \
    --resolve mutabik.site:443:127.0.0.1 \
    https://mutabik.site/api/bff/health >/dev/null 2>&1; then
    healthy=1
    break
  fi
  sleep 5
done
if (( healthy == 0 )); then
  echo 'The local HTTPS health check did not pass within two minutes.' >&2
  exit 1
fi

"${compose[@]}" ps
release_ok=1

# Keep the running version and one prior version for application rollback.
mapfile -t old_images < <(sudo -n docker image ls --format '{{.Repository}}:{{.Tag}}' | \
  grep -E '^ghcr.io/muratakdere/(mutabik-api|mutabik-api-migrator|mutabik-web):[0-9a-f]{40}$' || true)
for image in "${old_images[@]}"; do
  case "$image" in
    "$api_image"|"$web_image"|"$migrator_image"|"$previous_api_image"|"$previous_web_image"|"$previous_migrator_image")
      continue
      ;;
  esac
  sudo -n docker image rm "$image" >/dev/null || true
done

echo "Release healthy: ${release_sha}"
