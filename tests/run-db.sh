#!/usr/bin/env bash
# Runs the migration and access tests on a throwaway local Postgres (needs Postgres installed).
set -euo pipefail
cd "$(dirname "$0")/.."
bin=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
dir=$(mktemp -d); chmod 777 "$dir"
as() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
trap 'as "$bin/pg_ctl" -D "$dir/d" -m immediate stop >/dev/null; rm -rf "$dir"' EXIT
as "$bin/initdb" -D "$dir/d" -U postgres -A trust >/dev/null
as "$bin/pg_ctl" -D "$dir/d" -o "-k $dir -h ''" -l "$dir/log" -w start >/dev/null
for f in tests/local_stub.sql supabase/migrations/*.sql tests/access.sql; do
  psql -q -h "$dir" -U postgres -v ON_ERROR_STOP=1 -f "$f" 2>&1 | grep -E 'ok  |ERROR|FAIL' || true
  [ "${PIPESTATUS[0]}" = 0 ] || exit 1
done
