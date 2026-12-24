#!/usr/bin/env bash
# Copies everything needed to rebuild the site to this Mac: the database, the
# films, and the settings with their keys. Keep the folder private.
set -euo pipefail
source "$(dirname "$0")/config.sh"

TO="${1:-$HOME/Fayed-backup}"
mkdir -p "$TO/storage" && chmod 700 "$TO"
"${SSH[@]}" "$SERVER" "systemctl start fayed-backup && cat /var/backups/fayed/latest.dump" >"$TO/database.dump"
"${SSH[@]}" "$SERVER" "cat /etc/fayed/env" >"$TO/env" && chmod 600 "$TO/env"
rsync -a --partial --progress -e "${SSH[*]}" "$SERVER:/var/lib/fayed/storage/" "$TO/storage/"
say "Saved in $TO"
