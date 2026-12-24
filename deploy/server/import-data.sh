#!/usr/bin/env bash
# Fills the empty database with the course from the Mac, on standard input,
# and leaves behind what was only for testing: students, payments, coupons.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
cd /tmp

dump="$(mktemp)"
trap 'rm -f "$dump"' EXIT
cat >"$dump"
chmod 644 "$dump"

systemctl stop fayed 2>/dev/null || true
runuser -u postgres -- dropdb --if-exists fayed
runuser -u postgres -- createdb -O fayed fayed
runuser -u postgres -- pg_restore --no-owner --no-privileges --role=fayed --exit-on-error -d fayed "$dump"
runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 -1 -d fayed <"$here/only-the-course.sql"

chown -R fayed:fayed /var/lib/fayed/storage
touch /etc/fayed/data-moved
