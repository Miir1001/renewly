#!/usr/bin/env bash
# Runs the migrations and RLS tests against a throwaway local Postgres.
# Usage: supabase/tests/run.sh   (needs initdb/pg_ctl/psql on PATH or in /usr/lib/postgresql/*/bin)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bin="$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")"
data="$(mktemp -d)"
port=54329
trap '"$bin/pg_ctl" -D "$data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$data"' EXIT
"$bin/initdb" -D "$data" -U postgres -A trust >/dev/null
"$bin/pg_ctl" -D "$data" -o "-p $port -k $data -c listen_addresses=''" -w start >/dev/null
psql=(psql -h "$data" -p "$port" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${psql[@]}" -f "$here/auth_stub.sql"
for f in "$here"/../migrations/*.sql; do "${psql[@]}" -f "$f"; done
for t in "$here"/*_test.sql; do
  echo "$(basename "$t"):"
  "${psql[@]}" -f "$t" 2>&1 >/dev/null | sed 's/^psql:[^ ]* NOTICE:  /  /'
done
echo "All database tests passed."
