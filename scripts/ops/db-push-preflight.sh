#!/usr/bin/env bash
# Guards for the db-push workflow (docs/plans/M9.md § M9b, task 1). Runs before every dry run and push.
# Env: GITHUB_REF, CONFIRM (typed by the person running it), TARGET (production, the default, or staging),
# PROD_REF + SUPABASE_DB_URL (production), STAGING_PROJECT_REF + STAGING_DB_URL (staging; M16 decision 7).
# Resolves the target's PROJECT_REF and DB_URL, checks them, and appends them to $GITHUB_ENV for the later steps.
# Resolving here, not in workflow expressions, so an unset staging variable can never fall back to production.
# Prints no secret.
set -euo pipefail
fail() { echo "db-push refused: $1" >&2; exit 1; }

case "${TARGET:-production}" in
  production) PROJECT_REF="${PROD_REF:-}"; DB_URL="${SUPABASE_DB_URL:-}"; SECRET=SUPABASE_DB_URL ;;
  staging)
    PROJECT_REF="${STAGING_PROJECT_REF:-}"; DB_URL="${STAGING_DB_URL:-}"; SECRET=STAGING_DB_URL
    [ -n "$PROJECT_REF" ] || fail "staging does not exist yet: the repository variable STAGING_PROJECT_REF is not set"
    [ -n "$DB_URL" ] || fail "the STAGING_DB_URL secret is not set"
    case "$PROJECT_REF" in "${PROD_REF:-ajuktuguejaucjmuqvfw}"|ajuktuguejaucjmuqvfw|rnnndjssawuvvqotqgte|cbtmudxrfhymrbzdzpag)
      fail "STAGING_PROJECT_REF $PROJECT_REF is production or an off-limits project, not staging" ;; esac
    ;;
  *) fail "target must be production or staging (got ${TARGET})" ;;
esac
[ -n "$PROJECT_REF" ] || fail "no project ref for target ${TARGET:-production}"

[ "${GITHUB_REF:-}" = "refs/heads/main" ] || fail "run it on main only (got ${GITHUB_REF:-none})"
[ "${CONFIRM:-}" = "$PROJECT_REF" ] || fail "type the project ref $PROJECT_REF in 'confirm'"
case "$DB_URL" in *"$PROJECT_REF"*) ;; *) fail "the $SECRET secret is not for project $PROJECT_REF" ;; esac

# The first push must land in an empty database: no migration history and no table in public (M5: enrolment's
# fee_plan_id is NOT NULL with no backfill, so rows created by hand would break it).
has_history=$(psql "$DB_URL" -Atc "select to_regclass('supabase_migrations.schema_migrations') is not null")
if [ "$has_history" = "f" ]; then
  tables=$(psql "$DB_URL" -Atc "select count(*) from pg_tables where schemaname = 'public'")
  [ "$tables" = "0" ] || fail "first push, but public already has $tables table(s); nothing pushed"
fi
if [ -n "${GITHUB_ENV:-}" ]; then
  { echo "PROJECT_REF=$PROJECT_REF"; echo "DB_URL=$DB_URL"; } >> "$GITHUB_ENV"
fi
echo "db-push preflight ok (${TARGET:-production})"
