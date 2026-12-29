#!/usr/bin/env bash
# Prints one line for every video uploading, waiting or being prepared, and
# nothing at all when the machine is idle. Run as root on the server.
#
# Exit 0 and no output means "nothing in flight, go ahead". The caller reads
# the output, not the exit code, so a database that cannot be reached is a
# failure of this script and not a quiet "all clear".
set -euo pipefail
db="${1:-fayed}"
here="$(cd "$(dirname "$0")" && pwd)"

# From /tmp, so psql as postgres does not complain about a directory it
# cannot read.
cd /tmp
runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 --no-psqlrc -d "$db" -f "$here/video-in-flight.sql"
