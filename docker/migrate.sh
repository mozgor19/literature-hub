#!/bin/sh
set -eu
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

if [ "$(sql -tAc "SELECT to_regclass('setup.migrations') IS NOT NULL")" = f ]; then
  sql --single-transaction -f /docker/bootstrap.sql
fi
printf '%s\n' '\getenv password PGPASSWORD' "ALTER ROLE authenticator PASSWORD :'password';" | sql

for file in /migrations/*.sql; do
  name=$(basename "$file")
  [ -z "$(printf "SELECT 1 FROM setup.migrations WHERE name = :'name';\n" | sql -tA -v name="$name")" ] || continue
  echo "$name"
  sql -f "$file"
  printf "INSERT INTO setup.migrations (name) VALUES (:'name');\n" | sql -v name="$name"
done
echo "Veritabani hazir."
