#!/usr/bin/env bash
# Local drill only (docs/runbooks/restore.md): make the local stack look like a fresh Supabase project (empty
# public, no migration history, no users, no buckets). Refuses any database but the local stack.
set -euo pipefail
case "$DB_URL" in *127.0.0.1:44322*) ;; *) echo "local only" >&2; exit 1;; esac
H=(-H "Authorization: Bearer $SERVICE_ROLE_KEY")
for b in $(curl -s "${H[@]}" "$API_URL/storage/v1/bucket" | python3 -c "import json,sys;print(' '.join(b['id'] for b in json.load(sys.stdin)))"); do
  curl -s "${H[@]}" -X POST "$API_URL/storage/v1/bucket/$b/empty" >/dev/null
  curl -s "${H[@]}" -X DELETE "$API_URL/storage/v1/bucket/$b" >/dev/null
done
psql "$DB_URL" -q 2>/dev/null <<'SQL'
drop schema public cascade;
create schema public authorization pg_database_owner;
grant usage on schema public to postgres, anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
drop schema if exists supabase_migrations cascade;
delete from auth.identities; delete from auth.users;
SQL
echo "wiped: $(psql "$DB_URL" -Atc "select count(*) from pg_tables where schemaname='public'") tables, $(psql "$DB_URL" -Atc "select count(*) from storage.objects") objects"
