#!/usr/bin/env bash
# Puts the committed version on the server. If it does not start, the server
# goes back to the one before it by itself.
set -euo pipefail
source "$(dirname "$0")/config.sh"

# Nothing is sent, and nothing is touched, until the server says it is not in
# the middle of a video. A restart does not lose either one — an upload picks
# up where it stopped and a film goes back in the queue — but that is a reason
# not to panic, not a reason to interrupt an hour of somebody's evening.
check_nothing_in_flight

send_code
"${SSH[@]}" "$SERVER" "bash $REMOTE/release.sh $RELEASE $DOMAIN"
say "Done: https://$DOMAIN"
