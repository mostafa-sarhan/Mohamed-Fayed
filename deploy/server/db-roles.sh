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
# root:root 600. The site must not be able to read this.
#
# It was root:fayed 640, which let the site's own account read the password
# of the role that owns its tables — and that role can drop every table in
# the database. The whole point of the split is that a mistake in the site
# cannot reach those rights; leaving the password where the site can read it
# hands them straight back. Only root opens this file, and only root runs
# the migration that needs it.
chown root:root /etc/fayed/db-owner-password
chmod 600 /etc/fayed/db-owner-password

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
# `-1`: the whole file in one transaction, all of it or none of it.
#
# Without it psql runs the statements one at a time, and this file takes the
# rights away before it gives them back — `revoke all on schema public from
# fayed` is near the top and the grants are near the bottom. A failure in
# between leaves the site's role with no rights at all on its own database,
# which is the site down, with no error anywhere that says why. Reproduced on
# a scratch copy by breaking one statement in the middle: without `-1` the
# site could not read its lessons afterwards; with it, the script fails the
# same way and the site keeps working.
#
# Every statement in the file is transactional. ALTER DATABASE ... OWNER TO
# is; it is CREATE and DROP DATABASE that are not, and neither is here.
sql -1 -d "$db" -v app="$app" -v owner="$owner" -v db="$db" -f "$here/db-roles.sql"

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

# The owner's address is not written down anywhere the site can read.
#
# It used to be a MIGRATE_DATABASE_URL line in /etc/fayed/env, which the site
# reads at every start — so the password of the role that owns the tables sat
# in a file the site had open. `release.sh` builds that address itself now,
# as root, out of the password file, and hands it to the migration through
# the environment. So any such line left by an earlier version is taken out
# here, and this is the only place that has to remember it existed.
env=/etc/fayed/env
if [ -f "$env" ] && grep -q '^MIGRATE_DATABASE_URL=' "$env"; then
  tmp="$(mktemp)"
  grep -v '^MIGRATE_DATABASE_URL=' "$env" >"$tmp"
  chown root:fayed "$tmp"
  chmod 640 "$tmp"
  mv -f "$tmp" "$env"
  printf '\n    MIGRATE_DATABASE_URL taken out of %s: it held the owner password.\n' "$env"
fi

# And the one check that says the split is real: the site cannot read it.
if runuser -u fayed -s /bin/sh -c 'cat /etc/fayed/db-owner-password' >/dev/null 2>&1; then
  echo "STOPPED: the site's own account can read /etc/fayed/db-owner-password." >&2
  exit 1
fi
printf '    ok   the site cannot read the owner password\n'

echo
echo "The site connects as $app and can only read and write rows."
echo "Migrations run as $owner."
