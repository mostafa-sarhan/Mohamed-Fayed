#!/usr/bin/env bash
# The database, every night and before every new version. Kept two weeks.
set -euo pipefail
cd /var/backups/fayed
file="fayed-$(date +%Y%m%d-%H%M%S).dump"
pg_dump -Fc fayed >"$file.part"
mv "$file.part" "$file"
ln -sfn "$file" latest.dump
find . -name 'fayed-*' -mtime +14 -delete
