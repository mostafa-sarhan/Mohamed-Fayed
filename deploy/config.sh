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
