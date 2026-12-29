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

# The six numbers that say Mohamed's work is still there, one `name|number`
# per line. Read before a deploy and again after it.
take_counts() {
  local here
  here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  "${SSH[@]}" "$SERVER" "cd /tmp && runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 --no-psqlrc -d fayed -f -"     <"$here/server/counts.sql"
}

# Prints the two sets side by side, and says loudly if anything fell.
#
# A rise is not remarked on: somebody can sign up while a release builds. A
# fall is, every time, because there is no ordinary reason for one and the
# whole point of counting is the morning when there is.
#
# Returns 1 if a number went down, so the caller decides what that means.
# This one does not call `stop` itself: by the time it runs the new version
# is already live, and quitting silently would leave the loudest thing it
# has to say unsaid.
compare_counts() {
  local before="$1" after="$2" fell=0 name was now
  printf '\n'
  printf '    %-18s %8s %8s\n' "" "before" "after"
  while IFS='|' read -r name was; do
    [ -n "$name" ] || continue
    now="$(printf '%s\n' "$after" | awk -F'|' -v n="$name" '$1 == n { print $2 }')"
    if [ -n "$now" ] && [ "$now" -lt "$was" ] 2>/dev/null; then
      printf '    %-18s %8s %8s   <-- FELL by %s\n' "$name" "$was" "$now" "$((was - now))"
      fell=1
    else
      printf '    %-18s %8s %8s\n' "$name" "$was" "${now:-?}"
    fi
  done <<<"$before"

  if [ "$fell" -eq 1 ]; then
    printf '\n'
    # Padded by printf rather than by hand, because a box drawn by counting
    # spaces is a box with one crooked line in it.
    local edge="  ####################################################################"
    printf '%s\n' "$edge"
    local line
    for line in \
      "SOMETHING WENT MISSING." \
      "" \
      "A number above went down. A deploy does not remove anything," \
      "so this should not be possible and must not be waved through." \
      "" \
      "The site is running the new version. The backup taken minutes" \
      "ago is the newest file in /var/backups/fayed. Do not deploy" \
      "again until somebody has looked."
    do
      printf '  #  %-64s#\n' "$line"
    done
    printf '%s\n' "$edge"
    printf '\n'
    return 1
  fi
  return 0
}

# A dump of the database, taken now, before anything is changed.
#
# `systemctl start` on a oneshot unit waits for it, but says nothing useful
# when it fails, so the dump is looked for afterwards: a file under a minute
# old, which is the only evidence that matters. A deploy without this does
# not go on.
back_up_database() {
  "${SSH[@]}" "$SERVER" "
    set -euo pipefail
    systemctl start fayed-backup
    newest=\$(find /var/backups/fayed -name 'fayed-*.dump' -mmin -2 -print -quit)
    [ -n \"\$newest\" ] || { echo 'no new dump appeared' >&2; exit 1; }
    ls -lh \"\$newest\" | awk '{ print \"    \" \$9 \"  \" \$5 }'
  "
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
