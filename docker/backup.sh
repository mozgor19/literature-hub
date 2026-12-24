#!/bin/sh
set -u
umask 077
while true; do
  file="/yedekler/literature-hub-$(date +%F).dump"
  if pg_dump -Fc -f "$file.tmp" postgres; then
    chown "$(stat -c %u:%g /yedekler)" "$file.tmp" # readable for whoever owns the folder
    mv "$file.tmp" "$file"
    ls -1t /yedekler/literature-hub-*.dump | tail -n +15 | xargs -r rm --
  else
    rm -f "$file.tmp"
    echo "Yedek alinamadi" >&2
  fi
  sleep 86400
done
