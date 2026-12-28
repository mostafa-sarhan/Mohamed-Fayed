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
runuser -u postgres -- createdb -O fayed_owner fayed
# Restored as the role that owns the tables, so the tables it creates belong
# to it — a restore as the site's role would hand everything straight back and
# undo the split. --no-owner and --no-privileges throw away whatever the Mac's
# own database happened to say about owners and grants; db-roles.sh below is
# what decides them here.
runuser -u postgres -- pg_restore --no-owner --no-privileges --role=fayed_owner \
  --exit-on-error -d fayed "$dump"
runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 -1 -d fayed <"$here/only-the-course.sql"

# The grants again: these tables are new, so the ones made when the server was
# prepared do not cover them. Also checks, so an import that quietly left the
# site unable to read its own course is caught now and not by a visitor.
bash "$here/db-roles.sh" fayed fayed

chown -R fayed:fayed /var/lib/fayed/storage
touch /etc/fayed/data-moved
