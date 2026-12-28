#!/usr/bin/env bash
# Writes the site's settings, until the site has started once. Usage: write-env.sh <domain>, with the
# values that came from the Mac on standard input.
set -euo pipefail
domain="$1"
if [ -e /srv/fayed/current ]; then
  cat >/dev/null
  echo "Already written, so left as they are."
  exit 0
fi

umask 027
{
  cat
  cat <<SETTINGS
NODE_ENV="production"
PORT="4000"
DATABASE_URL="postgresql://fayed:$(cat /etc/fayed/db-password)@127.0.0.1:5432/fayed?schema=public"
# The role that owns the tables, used by \`prisma migrate deploy\` during a
# release and by nothing that runs afterwards. The site itself connects with
# DATABASE_URL above, which can only read and write rows: see db-roles.sh.
MIGRATE_DATABASE_URL="postgresql://fayed_owner:$(cat /etc/fayed/db-owner-password)@127.0.0.1:5432/fayed?schema=public"
CLIENT_ORIGIN="https://$domain"
JWT_SECRET="$(openssl rand -base64 48 | tr -d '\n')"
TRUST_PROXY="1"
STORAGE_DIR="/var/lib/fayed/storage"
SETTINGS
} >/etc/fayed/env.new
chown root:fayed /etc/fayed/env.new
mv /etc/fayed/env.new /etc/fayed/env
echo "Written."
