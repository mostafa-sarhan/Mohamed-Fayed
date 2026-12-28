# shellcheck shell=bash disable=SC2034,SC2164
# Where the site lives. Sourced by the scripts beside it, all run from the Mac.
DOMAIN="${DOMAIN:-mohamedfayed.io}"
SERVER="${SERVER:-root@mohamedfayed.io}"
SSH_PORT="${SSH_PORT:-22}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# One connection for the whole script, so the password is typed once.
LINE="$HOME/.ssh/fayed-%C"
SSH=(ssh -p "$SSH_PORT" -o ControlMaster=auto -o "ControlPath=$LINE" -o ControlPersist=15m
  -o ServerAliveInterval=30 -o StrictHostKeyChecking=accept-new)
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"

say() { printf '\n==> %s\n' "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

# Stops the deploy while a video is uploading, waiting or being prepared.
#
# Asked of the database over this same connection rather than fetched from
# the site: the answer names lessons and says how far each one has got, and
# the site has no business publishing that to anyone who asks. The deploy is
# already on the machine with a shell.
#
# The scripts for it live in the release that is already on the server, which
# is the first version of this file that can be run on an empty server — so
# it falls back to its own copy when the server has never had one.
check_nothing_in_flight() {
  local here busy
  here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

  say "Asking whether a video is in the middle of something"

  # Sent down the pipe rather than run from a path on the server, so the
  # check is the one in this working copy and does not depend on which
  # version happens to be installed there.
  busy="$("${SSH[@]}" "$SERVER" "cd /tmp && runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 --no-psqlrc -d fayed -f -"     <"$here/server/video-in-flight.sql")" ||
    stop "Could not ask the server about videos. Nothing was sent."

  [ -n "$busy" ] || { printf '    Nothing in flight.
'; return 0; }

  printf '
'
  printf '%s
' "$busy" | while IFS='|' read -r what which far since; do
    printf '    %-10s %-44s %5s   %s
' "$what" "$which" "$far" "$since"
  done
  printf '
'
  stop "A video is in the middle of something. Nothing was sent and nothing was changed.
       Wait for the lines above to finish, then run this again.
       An upload nobody has fed for an hour does not count and will not show here."
}

# Sends the committed code. What is not committed never reaches the server.
send_code() {
  cd "$ROOT"
  [ -z "$(git status --porcelain --untracked-files=no)" ] ||
    stop "There are changes that are not committed. Commit them first."
  RELEASE="$(git rev-parse --short=12 HEAD)"
  say "Sending version $RELEASE"
  git archive HEAD client server deploy | "${SSH[@]}" "$SERVER" \
    "set -e; d=/srv/fayed/releases/$RELEASE; mkdir -p \$d; tar -x -C \$d"
  REMOTE="/srv/fayed/releases/$RELEASE/deploy/server"
}
