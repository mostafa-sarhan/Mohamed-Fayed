#!/usr/bin/env bash
# Builds a version already in /srv/fayed/releases, switches to it, and goes
# back if it does not answer. Usage: release.sh <version> <domain>
set -euo pipefail
version="$1"
domain="$2"
new="/srv/fayed/releases/$version"
say() { printf '\n==> %s\n' "$*"; }
as_site() { runuser -u fayed -- env HOME=/var/lib/fayed npm_config_update_notifier=false "$@"; }

chown -R fayed:fayed "$new"
ln -sfn /etc/fayed/env "$new/server/.env"
google="$(sed -n 's/^GOOGLE_CLIENT_ID="\(.*\)"$/\1/p' /etc/fayed/env)"

say "Building (a few minutes)"
cd "$new/server"
as_site npm ci --no-audit --no-fund --loglevel=error
as_site npm run --silent build
cd "$new/client"
as_site npm ci --no-audit --no-fund --loglevel=error
as_site env VITE_SITE_URL="https://$domain" VITE_COMING_SOON=false VITE_GOOGLE_CLIENT_ID="$google" \
  npm run --silent build -- --logLevel error
rm -rf node_modules

say "Database"
systemctl start fayed-backup
cd "$new/server"
as_site npm run --silent db:deploy

say "Starting"
install -m 644 "$new/deploy/server/fayed.service" /etc/systemd/system/fayed.service
systemctl daemon-reload
before="$(readlink /srv/fayed/current || true)"

switch_to() {
  ln -sfn "$1" /srv/fayed/current.new && mv -T /srv/fayed/current.new /srv/fayed/current
  bash "$1/deploy/server/web.sh" "$domain"
  systemctl restart fayed
}
healthy() {
  for _ in $(seq 30); do
    curl -fs -m 5 http://127.0.0.1:4000/api/health | grep -q '"db":true' && return 0
    sleep 1
  done
  return 1
}

if ! { switch_to "$new" && healthy; }; then
  journalctl -u fayed -n 25 --no-pager >&2
  if [ -n "$before" ] && [ "$before" != "$new" ]; then
    switch_to "$before"
    healthy && echo "STOPPED: the new version did not start. The one before it is back." >&2
  else
    systemctl stop fayed
    rm -f /srv/fayed/current
    echo "STOPPED: the site did not start. The lines above say why." >&2
  fi
  exit 1
fi

# This one and the two before it are kept.
find /srv/fayed/releases -mindepth 1 -maxdepth 1 -printf '%T@ %p\n' | sort -rn | cut -d' ' -f2- | tail -n +4 |
  while read -r old; do
    [ "$old" = "$new" ] || [ "$old" = "$before" ] || rm -rf "$old"
  done
echo "Running $version."
