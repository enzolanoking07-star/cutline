#!/usr/bin/env bash
# Runs migrations, seed and database tests against a throwaway database on a
# plain local PostgreSQL (no Docker / Supabase CLI needed).
#
#   PGHOST=/path/to/socket PGPORT=5432 PGUSER=postgres ./supabase/run-local-tests.sh
#
# With the Supabase CLI you can instead run: supabase db reset && supabase test db
set -euo pipefail
cd "$(dirname "$0")"
DB="cutline_test_$$"
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -d "$DB")

createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT

"${PSQL[@]}" -f tests/00_local_supabase_stub.sql
for f in migrations/*.sql; do
  echo "migrate: $f"
  "${PSQL[@]}" -f "$f"
done
echo "seed: seed.sql"
"${PSQL[@]}" -f seed.sql
for f in tests/[1-9]*.sql; do
  echo "test: $f"
  "${PSQL[@]}" -f "$f"
done
echo "ALL DATABASE TESTS PASSED"
