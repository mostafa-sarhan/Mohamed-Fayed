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

# Counted before anything moves, so the "after" has something to be compared
# with even if the release itself goes wrong halfway.
say "Counting what is there now"
before="$(take_counts)" || stop "Could not count what is on the server. Nothing was sent."
printf '%s\n' "$before" | sed 's/|/: /; s/^/    /'

send_code
"${SSH[@]}" "$SERVER" "bash $REMOTE/release.sh $RELEASE $DOMAIN"

say "Counting again"
after="$(take_counts)" ||
  stop "The new version is running, but the counts could not be read. Check the site, then run deploy/counts.sh."
compare_counts "$before" "$after" || exit 1

say "Done: https://$DOMAIN"
