#!/usr/bin/env bash
# Puts the committed version on the server. If it does not start, the server
# goes back to the one before it by itself.
set -euo pipefail
source "$(dirname "$0")/config.sh"

send_code
"${SSH[@]}" "$SERVER" "bash $REMOTE/release.sh $RELEASE $DOMAIN"
say "Done: https://$DOMAIN"
