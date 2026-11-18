#!/usr/bin/env bash
# Guards for the db-push workflow (docs/plans/M9.md § M9b, task 1). Runs before every dry run and push.
# Env: GITHUB_REF, CONFIRM (typed by the person running it), PROJECT_REF, DB_URL. Prints no secret.
set -euo pipefail
fail() { echo "db-push refused: $1" >&2; exit 1; }

[ "${GITHUB_REF:-}" = "refs/heads/main" ] || fail "run it on main only (got ${GITHUB_REF:-none})"
[ "${CONFIRM:-}" = "$PROJECT_REF" ] || fail "type the project ref $PROJECT_REF in 'confirm'"
case "$DB_URL" in *"$PROJECT_REF"*) ;; *) fail "the SUPABASE_DB_URL secret is not for project $PROJECT_REF" ;; esac

# The first push must land in an empty database: no migration history and no table in public (M5: enrolment's
# fee_plan_id is NOT NULL with no backfill, so rows created by hand would break it).
has_history=$(psql "$DB_URL" -Atc "select to_regclass('supabase_migrations.schema_migrations') is not null")
if [ "$has_history" = "f" ]; then
  tables=$(psql "$DB_URL" -Atc "select count(*) from pg_tables where schemaname = 'public'")
  [ "$tables" = "0" ] || fail "first push, but public already has $tables table(s); nothing pushed"
fi
echo "db-push preflight ok"
