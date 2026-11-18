#!/usr/bin/env bash
# One encrypted backup archive (docs/plans/M9.md § M9b, task 2): the database (public and the migration history;
# auth users and identities) and every Storage object. Restore: scripts/ops/restore.sh.
# Usage: backup.sh <out.tar.gpg>
# Env: DB_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BACKUP_PUBLIC_KEY (an armored public key file),
#      PG_DUMP (optional: a pg_dump at least as new as the server, 17).
set -euo pipefail
out=${1:?usage: backup.sh <out.tar.gpg>}
: "${DB_URL:?}" "${BACKUP_PUBLIC_KEY:?}"
[ -s "$BACKUP_PUBLIC_KEY" ] || { echo "backup refused: no public key at $BACKUP_PUBLIC_KEY" >&2; exit 1; }
pg_dump=${PG_DUMP:-pg_dump}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# One dump, so staff logins and public are one consistent snapshot. pg_dump ignores -n once -t is given, so the
# whole auth schema is dumped; restore.sh takes only the rows of auth.users and auth.identities from it.
$pg_dump "$DB_URL" --format=custom --no-owner -n public -n supabase_migrations -n auth > "$work/db.dump"
pnpm exec tsx scripts/ops/storage-mirror.ts download "$work/storage"

tar -C "$work" -cf - . | gpg --batch --yes --quiet --trust-model always --recipient-file "$BACKUP_PUBLIC_KEY" \
  --encrypt --output "$out"
echo "backup: $(du -h "$out" | cut -f1) written"
