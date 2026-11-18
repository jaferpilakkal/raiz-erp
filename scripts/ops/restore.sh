#!/usr/bin/env bash
# Restores a backup archive from backup.sh into a fresh Supabase project (docs/runbooks/restore.md).
# Usage: restore.sh <archive.tar.gpg>
# Env: DB_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (all of the TARGET project), PG_RESTORE (optional: a 17
#      pg_restore). The private key must be in the gpg keyring. The target's public schema must be empty.
set -euo pipefail
archive=${1:?usage: restore.sh <archive.tar.gpg>}
: "${DB_URL:?}"
pg_restore=${PG_RESTORE:-pg_restore}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# A fresh project only: no table in public and no user (a failed earlier attempt must be undone first).
tables=$(psql "$DB_URL" -Atc "select count(*) from pg_tables where schemaname = 'public'")
[ "$tables" = "0" ] || { echo "restore refused: the target's public schema has $tables table(s)" >&2; exit 1; }
users=$(psql "$DB_URL" -Atc "select count(*) from auth.users")
[ "$users" = "0" ] || { echo "restore refused: the target already has $users auth user(s)" >&2; exit 1; }

gpg --batch --quiet --decrypt "$archive" | tar -x -C "$work"
$pg_restore --list "$work/db.dump" > "$work/all.list"
# Staff logins first (user_profile references auth.users): only the rows, into the project's own auth tables.
{ grep -E ' TABLE DATA auth users ' "$work/all.list"; grep -E ' TABLE DATA auth identities ' "$work/all.list"; } \
  > "$work/auth.list"
$pg_restore --dbname="$DB_URL" --data-only --exit-on-error --single-transaction --use-list="$work/auth.list" \
  "$work/db.dump"
# Schema and data together, in one transaction: triggers are created after the data, so the audit log gains no
# rows, and a failure leaves nothing half-restored. Skipped: the public schema itself, its comment, and the
# platform's own default privileges (role supabase_admin), which a fresh project already has and postgres may not set.
# Skipped too: every auth entry (the project has its own auth schema; the users' rows went in above).
grep -vE ' SCHEMA - (public|auth) |COMMENT - SCHEMA public |DEFAULT ACL .* supabase_admin$|^[0-9]+; [0-9]+ [0-9]+ [A-Z ]+ auth ' \
  "$work/all.list" > "$work/db.list"
$pg_restore --dbname="$DB_URL" --no-owner --exit-on-error --single-transaction --use-list="$work/db.list" \
  "$work/db.dump"
# A dump records grants, never revokes, and a fresh project grants every new table and function to anon and
# authenticated. The migrations revoke those after creating their objects; do the same here.
psql "$DB_URL" -q -v ON_ERROR_STOP=1 -c "
  REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
  REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
  REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;"
open=$(psql "$DB_URL" -Atc "select count(*) from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'authenticated')")
[ "$open" = "0" ] || { echo "restore FAILED a check: anon/authenticated hold $open table grants in public" >&2; exit 1; }
pnpm exec tsx scripts/ops/storage-mirror.ts upload "$work/storage"
echo "restore: done"
