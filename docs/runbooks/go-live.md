# Runbook: go-live (M9b part B)

**Release 1 (the owner, 24 Nov 2026): admission and fee collection go live together.** B1–B8 go ahead now; B9
(the e2e run and the wipe), B10, B11 (one UAT of both portals) and B12 wait for Phase 2's M16 (`docs/roadmap.md`).

The steps on the client's accounts, in order, after the M9b PR has merged. Each step is asked of the owner first and
done one at a time; the session records each in `docs/journal.md` (what changed, where, by whom). The owner or the
client types every secret into the provider's settings: never into chat, a commit or a log. The plan and the owner's
decisions: `docs/plans/M9.md` § M9b. Production project: **"Raiz ERP Production"**, ref `ajuktuguejaucjmuqvfw`,
`ap-south-1`. Never touch the other two Supabase projects (CLAUDE.md).

**Plans (decision 1):** Supabase free, Vercel Hobby, GitHub free, risk accepted by the owner: no Supabase backups (the
daily R2 backup is the only one), the project pauses after about a week idle (the `backup` workflow's first step
queries the database every night, which keeps it awake even while the backup itself fails before B7), Vercel Hobby's
terms forbid commercial use, pushes to `main` are reported, not blocked.

## B1. Accounts — owner and client
- [ ] Supabase org "Raiz ERP" belongs to the client; the owner is a member.
- [ ] Vercel: the project `raiz-erp` (today in team `raiz-learning-centre`) on the client's account; decide whether
      it is used or moved. Production branch `main`.
- [ ] Cloudflare (R2) and Google Workspace accounts on the client's domain; the owner a member where needed.

## B2. Supabase settings — owner, in the dashboard
- [ ] Authentication → URL configuration: Site URL = the production address (B5); redirect URLs = that address.
- [ ] Authentication → sign-ups off (invites still work); minimum password length 12; secure password change on
      (a change needs a recent sign-in); leaked-password protection on if the plan offers it.
- [ ] Authentication → Email templates: "Invite user" and "Reset password" from `supabase/templates/invite.html` and
      `recovery.html` (subjects as in `supabase/config.toml`). Without them the links do not reach `/auth/confirm`.
- [ ] Authentication → SMTP: Google Workspace (decision 2): host `smtp.gmail.com`, port 587, a Workspace mailbox
      and its app password, sender name "Raiz Admissions". Send one test invite to the owner. **Blocked until the
      client has Workspace.**
- [ ] Data API: no exposed schema (or the Data API off). Every table already has RLS on and no policies.
- [ ] Database password reset to a long random one, stored by the client.

## B3. GitHub secrets — owner, repo Settings → Secrets and variables → Actions
| Secret | Value | Used by |
|---|---|---|
| `SUPABASE_DB_URL` | session pooler URL, port 5432, with the database password | db-push, backup and its keep-awake step, retention |
| `SUPABASE_URL` | `https://ajuktuguejaucjmuqvfw.supabase.co` | backup (storage), retention (removes photos) |
| `SUPABASE_SERVICE_ROLE_KEY` | the secret key (`sb_secret_…`), the same value as `SUPABASE_SECRET_KEY` in B5 | backup (storage), retention (removes photos) |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | an R2 API token limited to the backup bucket | backup |
| `R2_ENDPOINT` | `https://<account id>.r2.cloudflarestorage.com` | backup |
| `R2_BUCKET` | the bucket's name | backup |

The secret keeps its old name; the workflow hands it to the scripts as `SUPABASE_SECRET_KEY`, the name the code reads.

## B4. First push — owner runs, session reads
- [ ] Actions → db-push → Run workflow on `main`, `confirm` = `ajuktuguejaucjmuqvfw`, apply unticked. The log lists
      every migration as pending and the preflight passes (empty database).
- [ ] Read the list together; run again with apply ticked.
- [ ] Advisors (security and performance), read only, asked first: clean, or each finding recorded with its fix.
- [ ] The migrations brought the masters (`m9b_masters`): two institutions, AY 2027–2028, the fee structure, zones.

## B5. Vercel — owner, project Settings → Environment Variables, **Production only**
Previews must never reach production: set these for the Production environment only.
| Variable | Value |
|---|---|
| `DATABASE_URL` | transaction pooler URL, port 6543 |
| `SUPABASE_URL` | `https://ajuktuguejaucjmuqvfw.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | the publishable key (`sb_publishable_…`) |
| `SUPABASE_SECRET_KEY` | the secret key (`sb_secret_…`) |
| `SENTRY_DSN` | from B6 |
| `APP_TIMEZONE` | `Asia/Dubai` |
- [ ] The domain (the client's, e.g. an `admissions.` subdomain) added and verified; HTTPS on. Until then the site
      is at `https://raiz-erp-six.vercel.app` (the project's own name on `vercel.app`; `raiz-erp.vercel.app` is
      another app, and `raiz-erp-raiz-learning-centre.vercel.app` sits behind a Vercel sign-in). Use the address you
      verified as `--site` in B10: it is where the one-time links will send the person's token.
- [ ] Once the domain is verified: GitHub repo Settings → Secrets and variables → Actions → **Variables** → New
      repository variable `PROD_URL` = that address (`https://…`, no trailing slash). The `Production smoke test`
      workflow checks `/apply` and `/login` there after every deploy; without the variable it checks
      `https://raiz-erp-six.vercel.app`. Then Actions → Production smoke test → Run workflow: green.
- [ ] Redeploy `main`; `/login` loads; `/apply` loads without a login.

## B6. Sentry — owner
- [ ] A project for the app; its DSN into Vercel (B5).
- [ ] One test error from production; the event holds no form data (`lib/sentry.ts` `beforeSend`). **Not possible
      yet without code:** Sentry runs on the server only (`instrumentation.ts`), and every page and route answers a
      bad link or bad input with a 404 or a refusal rather than an error, so nothing a person can do on the site
      sends an event on purpose. Missing: a way for a super admin to raise one test error (to be decided; not built).
      Until then, after the redeploy the project's Issues page stays empty until the first real server error, and
      `beforeSend` is covered by its unit test (`lib/__tests__/sentry.test.ts`).

## B7. Backups — owner and client
- [ ] The client creates an R2 bucket (private, no public access) and an API token for it alone (B3).
- [ ] The client makes a key pair (`gpg --quick-gen-key "Raiz backups" default default never`), keeps the private key
      offline in two places, and gives the owner the public key (`gpg --armor --export "Raiz backups"`).
- [ ] The public key is committed as `ops/backup-public-key.asc` through a PR.
- [ ] Actions → backup → Run workflow: green; the archive is in `daily/`; the retention step reports 0.
- [ ] The restore drill from that archive (`docs/runbooks/restore.md`), timed and recorded.

## B8. Masters checked — client
- [ ] Screen 10: each institution's trade licence number, address, logo and letterhead entered.
- [ ] Screen 10: each institution's admission number format and first number (ADR-019), behind the institution's 🔒:
      "Admission number format" and "First number". Both start as `RZ-{YYYY}-{NNN}` from 1 (migration
      `20261119132120`), so they share one series until one is changed. The record then shows "Next free: …".
- [ ] Screen 11: every fee figure checked against the FEE QUOTATIONS sheet (KG re-registration tuition is 6,000).

## B9. E2e on the production configuration — owner and session
- [ ] A fictional staff account; the e2e journey against the production address with fictional data only.
- [ ] The fictional data wiped, with the owner's OK at the time. The method is the owner's decision of 19 Nov 2026: a
      reviewed script, `scripts/ops/wipe-test-data.ts`. It deletes every form and what it made (students, guardians,
      enrolments, fee plans, documents, every photo); masters, divisions, class teachers, staff accounts, the export
      log and the audit log stay, and the audit log records each delete with the reason "test data wipe". In a new
      PowerShell window in the repository, on `main`, with the three values set as in B10:
      ```powershell
      pnpm exec tsx scripts/ops/wipe-test-data.ts --confirm ajuktuguejaucjmuqvfw
      ```
      That only counts. When the number of applications is the test forms and nothing else:
      ```powershell
      pnpm exec tsx scripts/ops/wipe-test-data.ts --confirm ajuktuguejaucjmuqvfw --wipe <that number>
      ```
      If a form has arrived since the count, it refuses and deletes nothing. "Left:" shows 0 everywhere. Then clear
      the values as in B10. Test staff accounts are not touched: they are deleted in Authentication → Users (B10).

## B10. People — client's super admin
- [ ] The client's super admin created. Only a super admin can invite, so the first one needs a way in. The owner's
      decision (18 Nov 2026): a reviewed script, run by the owner, once per account: `scripts/ops/create-staff.ts`.
      It makes the Auth user with the admin API's `generateLink` (no email, so it works before SMTP), writes the
      profile and institutions in one audited transaction (no actor, reason `bootstrap`), and prints a one-time link.
      The person opens it, sets a password and signs in. In a new PowerShell window in the repository, on `main`:
      the three values are typed here, never saved to a file or pasted into chat.
      ```powershell
      $env:DATABASE_URL = "<the session pooler URL of B3, the password percent-encoded>"
      $env:SUPABASE_URL = "https://ajuktuguejaucjmuqvfw.supabase.co"
      $env:SUPABASE_SECRET_KEY = "<the sb_secret_… key>"
      pnpm exec tsx scripts/ops/create-staff.ts --confirm ajuktuguejaucjmuqvfw --site https://<the app's address> --email <their email> --name "<full name>" --role super_admin
      ```
      Roles: `super_admin` (leave out `--institutions`), `admission_officer` and `academic_coordinator` (add
      `--institutions RZG`, `RLC` or `RZG,RLC`). The script refuses a target without `--confirm <project ref>`, a
      database URL of another project, an unknown institution code and an email that already has an Auth user.
      Then clear the values: `Remove-Item Env:DATABASE_URL, Env:SUPABASE_SECRET_KEY`.
- [ ] The link is a password in waiting: send it only to that person, over a channel only they read. It works once
      and lapses after the project's email OTP expiry (one hour by default). If it lapses unused, delete the user in
      Authentication → Users (their profile goes with it) and run the script again; once SMTP works, "Forgot
      password?" does the same. (Calling Supabase's admin API yourself from PowerShell with a secret key needs
      `-UserAgent` set to anything but the default: its default starts with `Mozilla`, and Supabase answers
      "Forbidden use of secret API key in browser".)
- [ ] Before SMTP (decision 2) the same script makes throwaway test accounts (fictional emails, e.g. `officer@raiz.test`,
      one per role) for B9 and for trying the portals by hand. Delete each in Authentication → Users before go-live.
- [ ] Staff invited on screen 10 by the super admin (this sends email: it needs SMTP, B2); each signs in.

## B11. UAT — client
- [ ] The client walks `docs/runbooks/uat.md` on production with fictional data and completes one application end
      to end. The data is wiped again (the script of B9); advisors clean.

## B12. Sign-off
| Item | Signed by | Date |
|---|---|---|
| UAT script passed | client | |
| Restore drill timed | owner | |
| Backups running daily | owner | |
| Go-live: real admissions may start | client | |

- [ ] Once signed, `scripts/ops/wipe-test-data.ts` and its test are deleted through a PR: from then on every form is
      real.
