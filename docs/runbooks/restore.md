# Runbook: restore from a backup

Use it when production's data is lost or damaged, and for the restore drill (before go-live, then once a term). The
backup is made daily by `.github/workflows/backup.yml` (`scripts/ops/backup.sh`); this restores it with
`scripts/ops/restore.sh`. Supabase's free plan keeps no backups of its own, so these archives are the only copies.

**Who:** the owner, on their own computer (never a cloud session: the private key must not leave the owner's or the
client's hands). **Time:** about 2 s for the drill's data locally (18 Nov 2026); time each real run and record it.

## What you need
- The archive: `raiz-YYYY-MM-DD.tar.gpg` from the client's Cloudflare R2 bucket, folder `daily/` (14 daily and 8
  Sunday copies are kept). Pick the newest one from before the damage.
- The private key, from the client (kept offline). Import it: `gpg --import raiz-backup-private.asc`. Delete the file
  and, after the restore, the key (`gpg --delete-secret-keys …`) unless you keep it in a safe place by agreement.
- A target that looks like a fresh Supabase project: a new project in `ap-south-1` (production lost), or the local
  stack after `scripts/ops/local-fresh.sh` (a drill). `restore.sh` refuses a target whose public schema has tables.
  The free plan limits active projects per owner: the paused Sydney project may have to be deleted first (status,
  pending decision 1).
- `psql` and `pg_restore` 17, `gpg`, Node and `pnpm install` in a clone of this repo.

## Steps
1. Write down the time you start.
2. Set the target's details in the shell (never in a file you commit):
   `DB_URL` (session pooler, port 5432, or `postgresql://postgres:postgres@127.0.0.1:44322/postgres` locally),
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`; `PG_RESTORE=/usr/lib/postgresql/17/bin/pg_restore` if your default is
   older.
3. Run `scripts/ops/restore.sh raiz-YYYY-MM-DD.tar.gpg`. It refuses a target with tables in `public` or any auth user, then restores,
   in order: staff logins (the rows of `auth.users` and `auth.identities`), the schema and data of `public` and the migration history in one transaction (the audit log
   gains no rows), the migrations' revokes, then every bucket and file. It stops with "restore FAILED a check" if the
   API roles hold any table grant: do not use the project until that is fixed.
4. Check, against the numbers you expect (or the source, in a drill): the counts of `auth.users`, `application`,
   `student`, `enrolment`, `change_log`, `storage.objects`, and `supabase_migrations.schema_migrations` (it must equal
   the number of files in `supabase/migrations/`). A drill also runs `pnpm test:int` against the local target (one
   test can fail after a restore because foreign keys fire in a different order: plan M9, task 3).
5. Production only, each step asked of the owner first (they change shared settings):
   - Auth on the new project: Site URL, redirect URLs, sign-ups off, SMTP (`docs/runbooks/go-live.md`, B2).
   - Vercel production env vars to the new project (B5), then redeploy.
   - GitHub secrets `SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (B3).
   - The project ref in `.github/workflows/db-push.yml`, CLAUDE.md, ADR-010 and `docs/status.md`: a recorded
     decision, changed through a PR.
   - Staff sign in again (sessions do not survive a new project); their passwords do.
6. Write down the time you finish. Record the date, archive, target, times and counts in `docs/journal.md`.

Nothing is re-issued: letters and cards are versioned rows, restored with everything else.
