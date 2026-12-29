#!/usr/bin/env bash
# Everything the server needs before the first version. Safe to run again.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
say() { printf '\n==> %s\n' "$*"; }
here="$(cd "$(dirname "$0")" && pwd)"

busy="$(ss -Hltnp '( sport = :80 or sport = :443 )' | grep -v caddy || true)"
if [ -n "$busy" ]; then
  printf '\nSTOPPED: something else is answering on the web ports:\n%s\n' "$busy" >&2
  exit 1
fi

say "Installing what the site runs on (a few minutes)"
log=/var/log/fayed-prepare.log
{
  apt-get update -q &&
    apt-get install -yq --no-install-recommends \
      nodejs npm postgresql caddy ffmpeg rsync ufw unattended-upgrades openssl curl ca-certificates
} >"$log" 2>&1 || { tail -20 "$log" >&2; exit 1; }

node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' ||
  { echo "STOPPED: Node 22 or newer is needed, this is $(node -v)" >&2; exit 1; }

say "Firewall and security updates"
ufw allow "$(sshd -T | awk '$1 == "port" { print $2; exit }')/tcp" >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443 >/dev/null
ufw --force enable >/dev/null
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' \
  >/etc/apt/apt.conf.d/20auto-upgrades

say "The site's own account and folders"
id fayed >/dev/null 2>&1 || useradd --system --home-dir /var/lib/fayed --shell /usr/sbin/nologin fayed
install -d -o fayed -g fayed -m 750 /var/lib/fayed /var/lib/fayed/storage
install -d -o postgres -g postgres -m 700 /var/backups/fayed
install -d -o root -g fayed -m 750 /etc/fayed
install -d -m 755 /srv/fayed /srv/fayed/releases

say "Database"
systemctl enable --now postgresql >/dev/null 2>&1

# Nothing outside this machine may reach Postgres. Debian's default is already
# localhost, so this is mostly a guard against a future edit: a drop-in file
# rather than a change to postgresql.conf, so a package upgrade cannot quietly
# put it back, and the check below asks the running server rather than the
# file, because a conf that was never reloaded proves nothing.
for dir in /etc/postgresql/*/main/conf.d; do
  if [ -d "$dir" ]; then
    printf "listen_addresses = 'localhost'\n" >"$dir/10-localhost-only.conf"
  fi
done
systemctl reload-or-restart postgresql >/dev/null 2>&1
exposed="$(ss -Hltn 'sport = :5432' | awk '{ print $4 }' | grep -Ev '^(127\.0\.0\.1|\[::1\]):' || true)"
if [ -n "$exposed" ]; then
  printf '\nSTOPPED: Postgres is answering somewhere other than this machine:\n%s\n' "$exposed" >&2
  exit 1
fi
printf '    Postgres answers on this machine only.\n'

if [ ! -s /etc/fayed/db-password ]; then
  (umask 077 && openssl rand -hex 24 >/etc/fayed/db-password)
fi
cd /tmp
# See db-roles.sh: `grep -q` on the end of a pipe can report failure for a
# pipeline that matched, which under `set -e` ends the script.
if ! grep -q 1 <<<"$(runuser -u postgres -- psql -qtc "select 1 from pg_roles where rolname = 'fayed'")"; then
  runuser -u postgres -- createuser fayed
fi
printf "alter role fayed password '%s';" "$(cat /etc/fayed/db-password)" | runuser -u postgres -- psql -q
if ! grep -q 1 <<<"$(runuser -u postgres -- psql -qtc "select 1 from pg_database where datname = 'fayed'")"; then
  runuser -u postgres -- createdb -O fayed fayed
fi

# Two roles, not one: the site cannot change the shape of its own database.
# See db-roles.sh for what each may do and why.
bash "$here/db-roles.sh" fayed fayed

say "Services"
install -m 644 "$here/fayed.service" "$here/fayed-backup.service" "$here/fayed-backup.timer" /etc/systemd/system/
install -m 755 "$here/backup.sh" /usr/local/sbin/fayed-backup
systemctl daemon-reload
systemctl enable fayed >/dev/null 2>&1
systemctl enable --now fayed-backup.timer >/dev/null 2>&1
