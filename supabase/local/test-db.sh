#!/usr/bin/env bash
# Replays every migration on a throwaway local PostgreSQL (with the Supabase shim) and runs the pgTAP suites.
# CI uses the real Supabase stack instead (`supabase db start && supabase test db`); this is for machines without Docker.
# Needs: PostgreSQL 15+ server binaries and pgTAP installed. Usage: supabase/local/test-db.sh [port]
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${1:-54329}"; H="-h /tmp -p $PORT -U postgres"
psql $H -q -c "drop database if exists sehat_test" -c "create database sehat_test"
psql $H -d sehat_test -q -v ON_ERROR_STOP=1 -f local/supabase_shim.sql
for f in migrations/*.sql; do psql $H -d sehat_test -q -v ON_ERROR_STOP=1 -1 -f "$f" >/dev/null; done
fail=0
for t in tests/database/*.sql; do
  out=$(cd tests/database && psql $H -d sehat_test -tA -f "$(basename "$t")" 2>&1)
  n_ok=$(grep -c '^ok' <<<"$out" || true); n_bad=$(grep -c '^not ok' <<<"$out" || true)
  echo "$(basename "$t"): $n_ok passed, $n_bad failed"
  [ "$n_bad" -eq 0 ] && ! grep -q 'ERROR' <<<"$out" || { grep -E '^not ok|ERROR|^#' <<<"$out" | head -30; fail=1; }
done
exit $fail
