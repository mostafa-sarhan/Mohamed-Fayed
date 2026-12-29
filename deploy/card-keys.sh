#!/usr/bin/env bash
# Turns card payment on. Asks for XPay's live key and webhook secret on the
# server itself: they are not shown, and are never stored on this Mac.
set -euo pipefail
source "$(dirname "$0")/config.sh"

"${SSH[@]}" -t "$SERVER" "bash /srv/fayed/current/deploy/server/card-keys.sh $DOMAIN"
