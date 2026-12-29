#!/usr/bin/env bash
# Builds a version already in /srv/fayed/releases, switches to it, and goes
# back if it does not answer.
#
# Usage: release.sh <version> <domain> [--backup-taken]
#
# --backup-taken says the caller has already dumped the database, which
# deploy.sh does as its own step so that a failed backup stops a deploy
# before anything else has moved. Without it this takes its own dump.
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

# A dump exists, taken minutes ago, before the migration runs.
#
# deploy.sh takes it as its own step and says so with --backup-taken, so
# that a deploy stops on a failed backup before anything else has moved.
# Run by hand without that, this takes one itself — a release that migrates
# with no way back is the one mistake here that cannot be undone.
if [ "${3:-}" != "--backup-taken" ]; then
  systemctl start fayed-backup
  if ! grep -q . <<<"$(find /var/backups/fayed -name 'fayed-*.dump' -mmin -2 -print -quit)"; then
    echo "STOPPED: no backup was made, so the migration was not run. Check: df -h /var/backups" >&2
    exit 1
  fi
fi

cd "$new/server"

# The migration runs as the role that owns the tables, not as the site's.
#
# This script runs as root, and root is the only account that can read the
# owner's password. So the address is built here and handed to the migration
# through the environment. It is never written to a file the site reads, and
# never put on a command line: anything in argv is visible in `ps` to every
# account on the machine, while an exported variable is readable only by the
# process's own owner and root.
#
# Prisma's own dotenv does not overwrite a variable that is already set, so
# this DATABASE_URL wins over the one in /etc/fayed/env for the few seconds
# the migration takes. The service that starts afterwards reads that file and
# connects as the site, which cannot create, drop or alter anything.
if [ ! -s /etc/fayed/db-owner-password ]; then
  echo "STOPPED: /etc/fayed/db-owner-password is missing. Run deploy/server/db-roles.sh first." >&2
  exit 1
fi

# Handed over on standard input, not in the arguments.
#
# `env DATABASE_URL=... npm` would work and would also put the password in
# `ps` for every account on the machine for as long as the migration runs.
# A pipe is read by this process and no other, and the variable exists only
# inside the shell that exports it.
#
# Still run as the site's own account: everything in the release directory
# belongs to `fayed`, and npm writing a cache or a lockfile as root would
# leave files there the site cannot touch afterwards. The rights the
# migration needs come from the role in the address, not from the account
# running npm.
as_site bash -c '
  set -euo pipefail
  IFS= read -r DATABASE_URL
  export DATABASE_URL
  exec npm run --silent db:deploy
' <<<"postgresql://fayed_owner:$(cat /etc/fayed/db-owner-password)@127.0.0.1:5432/fayed?schema=public"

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
