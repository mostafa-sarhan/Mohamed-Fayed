#!/usr/bin/env bash
# What is on the server: modules, lessons, ready films, students, live
# enrolments and paid orders. Reads and changes nothing.
#
# The same six numbers a deploy takes before and after itself, so they can
# be looked at on an ordinary day too — and so there is something to run
# when a deploy says it could not read them afterwards.
set -euo pipefail
source "$(dirname "$0")/config.sh"

take_counts | sed 's/|/: /; s/^/    /'
