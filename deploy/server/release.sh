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
# As the role that owns the tables, not as the site's. Prisma's own dotenv
# does not overwrite a variable that is already set, so this wins over the
# DATABASE_URL in /etc/fayed/env for the few seconds the migration takes;
# the service that starts afterwards reads that file and connects as the
# site, which cannot create, drop or alter anything. See db-roles.sh.
if ! grep -q '^MIGRATE_DATABASE_URL=' /etc/fayed/env; then
  echo "STOPPED: /etc/fayed/env has no MIGRATE_DATABASE_URL. Run deploy/server/db-roles.sh first." >&2
  exit 1
fi
# The child reads the password out of the settings file itself rather than
# being handed it on a command line: anything in argv shows in `ps` to every
# user on the machine, while a variable set this way lives only in that
# process's own environment, which only its owner and root can read.
as_site bash -c 'set -euo pipefail
  line=$(grep -m1 "^MIGRATE_DATABASE_URL=" /etc/fayed/env)
  url=${line#MIGRATE_DATABASE_URL=}
  url=${url#\"}
  export DATABASE_URL=${url%\"}
  exec npm run --silent db:deploy'

# Any table the migration just created is granted to the site by the default
# privileges set in db-roles.sql — except this one, which the site must not
# reach: rows deleted from it make the next release run a migration twice.
# See db-roles.sql for the longer version.
runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 --no-psqlrc -d fayed \
  -c 'revoke insert, update, delete, truncate on table public."_prisma_migrations" from fayed'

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
    # Not `curl | grep -q`: `grep -q` leaves early, curl's write fails, and
    # under `pipefail` a site that answered perfectly well reads as one that
    # did not — which here means rolling a good release back.
    grep -q '"db":true' <<<"$(curl -fs -m 5 http://127.0.0.1:4000/api/health || true)" && return 0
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
