#!/usr/bin/env bash
# Puts the committed version on the server. One command, six steps, in this
# order:
#
#   1. ask whether anybody is in the middle of a video
#   2. count what is there
#   3. send the code
#   4. back up the database
#   5. set the database rights
#   6. build, migrate and switch over — and count again
#
# Any step that fails stops the deploy with the site still running the
# version it is running now, and says in one line what happened and what to
# do about it. Nothing here is a point of no return except step 6, and that
# one puts itself back if the new version does not answer.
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
before="$(take_counts)" ||
  stop "Could not count what is on the server. Nothing was sent. Check that the server is up: ssh $SERVER"
printf '%s\n' "$before" | sed 's/|/: /; s/^/    /'

send_code

say "Backing up the database"
back_up_database ||
  stop "The backup failed, so nothing was changed. Check the disk: ssh $SERVER df -h /var/backups"

say "Database rights"
"${SSH[@]}" "$SERVER" "bash $REMOTE/db-roles.sh" ||
  stop "Setting the database rights failed, and was rolled back whole. The site is untouched and still running. Read the message above it."

# The only step that changes what the public sees. It builds first, migrates,
# then switches, and puts the old version back by itself if the new one does
# not answer.
"${SSH[@]}" "$SERVER" "bash $REMOTE/release.sh $RELEASE $DOMAIN --backup-taken" ||
  stop "The release failed. The site is still on the version it was on, and the backup from a minute ago is /var/backups/fayed/latest.dump. Read the message above it."

say "Counting again"
after="$(take_counts)" ||
  stop "The new version is running, but the counts could not be read. Open https://$DOMAIN, then run deploy/counts.sh."
compare_counts "$before" "$after" || exit 1

say "Done: https://$DOMAIN"
