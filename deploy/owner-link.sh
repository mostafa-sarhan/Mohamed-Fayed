#!/usr/bin/env bash
# Prints a link, good for 30 minutes, to set the owner's password and phone.
#   deploy/owner-link.sh            for an owner who has neither yet
#   deploy/owner-link.sh --reset    clears both and starts again
set -euo pipefail
source "$(dirname "$0")/config.sh"

"${SSH[@]}" "$SERVER" "cd /srv/fayed/current/server && runuser -u fayed -- node dist/db/admin-setup.js ${1:+--reset}"
