#!/usr/bin/env bash
# Puts the database's two roles in order: the one that owns the tables and
# runs the migrations, and the one the site connects as, which can only read
# and write rows. Run as root on the server. Safe to run again.
#
# What each role may do, and why there are two, is in db-roles.sql. This file
# is what the server needs around that: the role itself, its password, the
# line in the settings file, and refusing to finish if the result is not what
# was asked for.
set -euo pipefail
db="${1:-fayed}"
app="${2:-fayed}"
owner="${app}_owner"
here="$(cd "$(dirname "$0")" && pwd)"
say() { printf '\n==> %s\n' "$*"; }

# From /tmp, so psql as postgres does not complain about a directory it
# cannot read.
cd /tmp
sql() { runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 --no-psqlrc "$@"; }

say "The role that owns the tables"
if [ ! -s /etc/fayed/db-owner-password ]; then
  (umask 077 && openssl rand -hex 24 >/etc/fayed/db-owner-password)
fi
chown root:fayed /etc/fayed/db-owner-password
chmod 640 /etc/fayed/db-owner-password

# No superuser, no new roles, no new databases: all it has is this one
# database, and that is the whole point of it.
# `grep -q <<<` and not `psql | grep -q`: `grep -q` stops reading at the
# first match and the write that was still coming fails, which under
# `pipefail` makes a pipeline that found what it was looking for report
# failure, sometimes. Under `set -e` that is a script that stops for having
# succeeded, on a machine slow enough and a day busy enough.
if ! grep -q 1 <<<"$(sql -tAc "select 1 from pg_roles where rolname = '$owner'")"; then
  sql -c "create role \"$owner\" login nocreatedb nocreaterole"
fi
printf "alter role \"%s\" password '%s';" "$owner" "$(cat /etc/fayed/db-owner-password)" | sql

say "Ownership and rights"
sql -d "$db" -v app="$app" -v owner="$owner" -v db="$db" -f "$here/db-roles.sql"

say "Checking"
# Asked of Postgres, not of the grants above: a grant that silently did not
# apply is caught here and not by a visitor.
result="$(sql -d "$db" -v app="$app" -v owner="$owner" -v db="$db" -f "$here/db-roles-check.sql")"
printf '%s\n' "$result" | sed 's/^/    /'

# And the one check that cannot be wrong, because it is not a question: try
# it. ON_ERROR_STOP is off here, since the error is the answer.
made="$(runuser -u postgres -- psql -qtAX --no-psqlrc -d "$db" \
  -c "set role \"$app\"; create table _rights_check_ (x int);" 2>&1 || true)"
case "$made" in
  *permission\ denied*) printf '    ok   a table it tried to create was refused\n' ;;
  *) printf '    NO   it created a table: %s\n' "$made" >&2
     runuser -u postgres -- psql -qX --no-psqlrc -d "$db" \
       -c 'drop table if exists _rights_check_' >/dev/null 2>&1 || true
     result="$result
NO" ;;
esac

if grep -q '^NO' <<<"$result"; then
  echo "STOPPED: the database rights are not what they should be." >&2
  exit 1
fi

# The settings file on a server set up before this split has no address for
# the owner role, and write-env.sh will not touch that file again once the
# site has run. So it is put there here: a release that cannot find it would
# try to migrate as the site's role, which can no longer create a table.
env=/etc/fayed/env
if [ -f "$env" ]; then
  url="postgresql://$owner:$(cat /etc/fayed/db-owner-password)@127.0.0.1:5432/$db?schema=public"
  tmp="$(mktemp)"
  # Rewritten rather than appended to, so running this again after the
  # password has been rolled leaves one line and not two.
  { grep -v '^MIGRATE_DATABASE_URL=' "$env" || true
    printf 'MIGRATE_DATABASE_URL="%s"\n' "$url"
  } >"$tmp"
  chown root:fayed "$tmp"
  chmod 640 "$tmp"
  mv -f "$tmp" "$env"
  printf '\n    MIGRATE_DATABASE_URL written to %s\n' "$env"
fi

echo
echo "The site connects as $app and can only read and write rows."
echo "Migrations run as $owner."
