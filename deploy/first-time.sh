#!/usr/bin/env bash
# The first deploy, once: prepares the server, moves the course over from this
# Mac, and starts the site. Safe to run again if it stops half way.
set -euo pipefail
source "$(dirname "$0")/config.sh"

ENV_FILE="$ROOT/server/.env"
DB_CONTAINER="${DB_CONTAINER:-course-platform-db}"
[ -f "$ENV_FILE" ] || stop "server/.env is not here."

# One value from server/.env, without its quotes or a comment after it.
value() {
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -1 | tr -d '\r' |
    sed -e 's/^"\([^"]*\)".*$/\1/' -e t -e "s/^'\([^']*\)'.*\$/\1/" -e t -e 's/[[:space:]]\{1,\}#.*$//' -e 's/[[:space:]]*$//'
}

for name in OWNER_EMAIL GOOGLE_CLIENT_ID TOTP_ENC_KEY VIDEO_ENC_KEY \
  SMTP_HOST SMTP_PORT SMTP_SECURE SMTP_USER SMTP_PASS MAIL_FROM; do
  [ -n "$(value $name)" ] || stop "$name is empty in server/.env."
done
docker exec "$DB_CONTAINER" pg_isready -U course -d course_platform >/dev/null ||
  stop "The database on this Mac is not running: docker start $DB_CONTAINER"

say "Connecting to $SERVER (type the server's password if it asks)"
"${SSH[@]}" "$SERVER" true

send_code
"${SSH[@]}" "$SERVER" "bash $REMOTE/prepare.sh"

say "Settings"
# Straight down the connection: never printed, never in a file here.
{
  for name in OWNER_EMAIL GOOGLE_CLIENT_ID TOTP_ENC_KEY VIDEO_ENC_KEY \
    SMTP_HOST SMTP_PORT SMTP_SECURE SMTP_USER SMTP_PASS MAIL_FROM; do
    printf '%s="%s"\n' "$name" "$(value $name)"
  done
} | "${SSH[@]}" "$SERVER" "bash $REMOTE/write-env.sh $DOMAIN"

if "${SSH[@]}" "$SERVER" "test -e /etc/fayed/data-moved"; then
  say "The course is already on the server, so it is left as it is"
else
  STORAGE="$(value STORAGE_DIR)"
  STORAGE="${STORAGE:-storage}"
  case "$STORAGE" in /*) ;; *) STORAGE="$ROOT/server/$STORAGE" ;; esac
  [ -d "$STORAGE" ] || stop "The films folder is not here: $STORAGE"

  say "Sending the films ($(du -sh "$STORAGE" | cut -f1)). This is the long part"
  rsync -a --partial --progress -e "${SSH[*]}" "$STORAGE/" "$SERVER:/var/lib/fayed/storage/"

  say "Sending the course"
  docker exec "$DB_CONTAINER" pg_dump -U course -Fc --no-owner --no-privileges course_platform |
    "${SSH[@]}" "$SERVER" "bash $REMOTE/import-data.sh"
fi

"${SSH[@]}" "$SERVER" "bash $REMOTE/release.sh $RELEASE $DOMAIN"
say "Done: https://$DOMAIN"
