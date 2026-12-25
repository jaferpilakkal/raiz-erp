# Runbook: go-live (M9b part B)

**The whole project goes live together** (the owner, 13 Dec 2026, ADR-045: handed over by 3 January 2027; before that, 24 Nov 2026, it was
admission and fee collection alone). Every portal is on the live site, so every step below can run. Each step names who does it: **owner**,
**client**, or **agent** (the Claude session, which never holds a secret and never sees the client's real data).

## Go-live day (the owner, 30 Nov 2026; brought up to date 25 Dec 2026)
Email works since 10 Dec 2026: Supabase's SMTP (B2) for invitations and "Forgot password?", the five mail settings (B5) for the app's own
mail. Steps 1 to 6 were done on 30 Nov 2026 ("Done so far" below); of step 5 the restore drill is not recorded yet. In this order:
1. **Owner, Supabase (B2 without SMTP):** URL configuration, sign-ups off, password rules, Data API, then the database
   password reset. The reset breaks the database URLs saved today, so steps 2 and 3 use the new one.
2. **Owner, GitHub (B3):** the secrets, `SUPABASE_DB_URL` with the new password, and the four `R2_*`.
3. **Owner, Vercel (B5, B6):** `DATABASE_URL` with the new password, `SENTRY_DSN` from a new Sentry project,
   `APP_TIMEZONE`; redeploy. The client's domain may follow later: the app works at `raiz-erp-six.vercel.app`.
4. **Agent:** the advisors (B4), the smoke test, `SENTRY_DSN` present in Production.
5. **Owner and agent, backups (B7):** the key pair (a helper in the owner's Terminal tab), the public key by the
   agent's PR, Actions → backup green, the restore drill (Docker Desktop running).
6. **Owner, the client's super admin (B10)** and one fictional test account per role.
7. **Client, masters (B8):** screen 10 (licence, address, logo, letterhead, number formats, Receipts box), screen 11.
8. **Owner, the test data cleared once (B9's script)** on Sunday 27 December, the day before the school's test starts, so that it starts on an empty site (Q47; why: the head of
   `docs/runbooks/uat.md`). Then **client with the owner, the UAT (B11):** every section of the script; the agent's own passes of steps 1–88 were on 30 Nov and 8 Dec 2026 (B9,
   `docs/plans/uat-e2e.md`); the script has been rewritten since, and sections R to W have not been walked yet.
9. **Owner, the wipe (B9)** with the client's OK at the time. Before it the autopilot is switched off (issue #52
   closed) until staging exists, so no run's live check writes test data to real production; the test accounts deleted; the agent reads the advisors.
   Then Accounts > Setup again for each institution with the real details (B9).
10. **Client, the carry-over's applications (B12)** by manual entry. The payments import may follow go-live, before
    the first real receipt.
11. **Client, the real staff (B10, B12a)**, each invited to their own address; then the other portals' own data (B12a).
12. **Sign-off (B14).** Then the agent deletes the wipe script through a PR.
13. **Client, the families invited (B12a)**, last: from then on parents see what the office has typed.

**Changed during the day** (the owner, 30 Nov 2026): Supabase's SMTP (Zoho, `smtppro.zoho.com`, the US data centre by
`raizlearning.ae`'s MX records) and the two email templates are set **today**, because the super admin creates the
other staff by invite on screen 10; only M15 (email to parents) waits. The owner signs B14 for the client. The restore
drill follows this week.

**Done so far, 30 Nov 2026:**
- B2: Site URL and redirect set, sign-ups off, password at least 12 with secure change, Data API off (the app uses
  only Auth and Storage), the database password reset by the owner (the new one checked by a `db-push` dry run and the
  live form). Leaked-password protection needs Pro: off.
- B3: `SUPABASE_DB_URL` (owner), `SUPABASE_URL`, `R2_ENDPOINT` and `R2_BUCKET` (`raiz-erp-backup`, agent).
- B5: the app answers at `https://app.raizlearning.ae`; `PROD_URL` set; the smoke test green there.
- B6: Sentry project `raiz-erp` in org `raiz-learning-centre`, made by the agent; its DSN into Vercel by the owner.
- B2 (later the same day): the Site URL and redirect moved to `https://app.raizlearning.ae`; Zoho SMTP
  (`smtppro.zoho.com:465`, `office@raizlearning.ae`, sender "Raiz Admissions", the app password typed by the owner);
  the invite and reset templates from `supabase/templates/` with the subjects of `supabase/config.toml`. Checked:
  "Forgot password?" on the live site delivered the reset mail and the owner signed in with it.
- B4: advisors read (13:00 UAE). Security: RLS on with no policies on 32 tables (by design, ADR-002); leaked-password
  protection off (Pro only, accepted); `change_log_immutable` had no fixed `search_path`: fixed by migration
  `change_log_search_path`. Performance: 53 foreign keys without an index (tables of hundreds of rows: accepted, to
  look at again when a list slows down); one unused index (`payment_cancelled_imported_receipt_no`, used once imports
  are cancelled: kept).
- B7: the first backup run green (`raiz-2026-11-30.tar.gpg` in `daily/`, retention 0); the restore drill this week.
- B10: the super admin account already existed (made earlier); the owner reset its password by email and signed in.
- B7: the key pair made in the owner's Terminal by a helper (a throwaway gpg home, a random passphrase shown only
  there); the private key and passphrase kept by the owner and given to the client; the public key committed.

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
- [x] Vercel: the project `raiz-erp` in team `raiz-learning-centre` is the owner's and stays there (the owner,
      30 Nov 2026). Production branch `main`.
- [ ] Cloudflare (R2): account and bucket made (the owner, 30 Nov 2026). Zoho Mail on `raizlearning.ae`, mailbox
      `office@raizlearning.ae`; the owner a member where needed.

## B2. Supabase settings — owner, in the dashboard
- [ ] Authentication → URL configuration: Site URL = the production address (B5); redirect URLs = that address.
- [ ] Authentication → sign-ups off (invites still work); minimum password length 12; secure password change on
      (a change needs a recent sign-in); leaked-password protection on if the plan offers it.
- [ ] Before the families are invited (stage 4): Authentication → Rate limits → sign-ups and sign-ins raised, for example to 300 in 5 minutes. Supabase counts them
      by address, and every parent and member of staff reaches it from the app's own server (ADR-059); the app has its own limits for each email and connection.
- [ ] Authentication → Email templates: "Invite user" and "Reset password" from `supabase/templates/invite.html` and
      `recovery.html` (subjects as in `supabase/config.toml`). Without them the links do not reach `/auth/confirm`.
- [ ] Authentication → SMTP: Zoho Mail (ADR-029): host `smtppro.zoho.com` (or `.in`, `.eu`, … — the ending of
      the address the mailbox is opened at, e.g. `mail.zoho.eu` → `smtppro.zoho.eu`), port 465, username and sender
      address `office@raizlearning.ae`, password an app-specific password made in Zoho Accounts → Security (never
      the mailbox password; never in chat), sender name "Raiz Admissions". SMTP needs a paid Zoho plan. Send one
      test invite to the owner.
- [ ] Data API: no exposed schema (or the Data API off). Every table already has RLS on and no policies.
- [ ] Database password reset to a long random one, stored by the client.

## B3. GitHub secrets — owner, repo Settings → Secrets and variables → Actions
| Secret | Value | Used by |
|---|---|---|
| `SUPABASE_DB_URL` | session pooler URL, port 5432, with the database password | db-push, backup and its keep-awake step, retention |
| `SUPABASE_URL` | `https://ajuktuguejaucjmuqvfw.supabase.co` | backup (storage), retention (removes photos, documents and day-old uploads) |
| `SUPABASE_SERVICE_ROLE_KEY` | the secret key (`sb_secret_…`), the same value as `SUPABASE_SECRET_KEY` in B5 | backup (storage), retention (removes photos, documents and day-old uploads) |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | an R2 API token limited to the backup bucket | backup |
| `R2_ENDPOINT` | `https://<account id>.r2.cloudflarestorage.com` | backup |
| `R2_BUCKET` | the bucket's name | backup |
| `CRON_SECRET` | the same value as in Vercel (B5): run `node scripts/ops/cron-secret.mjs` once and paste it in both places before copying anything else (it makes a new one each time: one already in Vercel is replaced there too), then redeploy | invitations: every hour the next 40 parents' invitations and re-registration mails (Q41). Without it the hourly job does nothing and the daily run sends 40 a day |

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
| `SMTP_HOST` | the school mailbox's SMTP server (Zoho: `smtppro.zoho.com`), ADR-029 |
| `SMTP_PORT` | `465` (SSL), or `587` (TLS) |
| `SMTP_USER` | the mailbox, `office@raizlearning.ae` |
| `SMTP_PASSWORD` | the mailbox's app password (typed here only, never in chat or the repository) |
| `MAIL_FROM` | the same mailbox; the parent sees the institution's name on it |
| `CRON_SECRET` | a long random text, made and copied by `node scripts/ops/cron-secret.mjs` (it never shows it); Vercel sends it with the daily run and the reminders of the 28th (ADR-047) |
| `NOMOD_KEY_RZG`, `NOMOD_KEY_RLC` | each institution's own Nomod key, of the type "Nomod Hosted Checkout" (Nomod: Settings → Tools & customisations → Apps & APIs; shown once, typed here only) |
| `NOMOD_WEBHOOK_SECRET_RZG`, `NOMOD_WEBHOOK_SECRET_RLC` | the signing secret (`whsec_…`) of that institution's webhook, below |
| `NOMOD_API_URL` | left empty: only the browser test's stand-in uses it, and it is ignored on Vercel |
- [x] The five mail settings set (the owner; the app's own mail to parents and staff, the owner's changes of
      8 Dec 2026, PR 5). Without `SMTP_HOST` and `MAIL_FROM` the app sends nothing and its screens say "Email is not
      set up". Checked by PR 5's live check (10 Dec 2026: production sends; the mails went to `@example.com`) and by UAT
      steps 67 to 67f (a mail arriving in a real inbox).
- [ ] Paying online (ADR-060), for each institution in its own Nomod account, before families are told of it: a webhook of the type **Nomod Hosted Checkout** (no other type: it would report the counter's payments too) with the event `charge.completed`,
      to `https://app.raizlearning.ae/api/nomod/rzg` for Raiz Global and `…/api/nomod/rlc` for Raiz Learning Centre; its signing secret and the key set above; redeploy. Then the owner pays one small amount as a made-up family, sees the receipt, and pays it
      back in Nomod. Until both settings are there, no Pay button and no payment link show.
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
      sends an event on purpose. Decided (the owner, 30 Nov 2026, on the agent's recommendation): no test-error
      button, as no screen in the wireframe has one. The agent checks `SENTRY_DSN` is set for Production in Vercel;
      after the redeploy the project's Issues page stays empty until the first real server error, and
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
      "Admission number format" and "First number". Raiz Learning Centre starts as `RZ-{YYYY}-{NNN}` and Raiz Global as
      `RZG-{YYYY}-{NNN}`, each from 1 (migration `20261219204812`): each counts its own series, and the other's format is
      refused. The record then shows "Next free: …".
- [ ] Screen 11: every fee figure checked against the FEE QUOTATIONS sheet (KG re-registration tuition is 6,000).
- [ ] Phase 2, screen 10, each institution's **Receipts** box, behind its 🔒 — client's super admin, with the numbers
      in front of them:
      - TRN (15 digits), bank, account name, account number and IBAN: they print on every receipt, credit note and
        refund letter.
      - Receipt number format, e.g. `RLC-T{T}-{YYYY}-{NNNN}` (`{T}` the term of the payment date, `{YYYY}` the
        academic year the money is received in; a year token is required), and its First number, which is that year's alone:
        a new year starts at 1.
      - Credit note format, e.g. `RLC-CN-{YYYY}-{NNNN}` (it must differ from the receipt format), and its First
        number (1, unless the sheet already issued credit notes).
      - The receipt First number is set again in B12, after the sheet's last number. A changed format or number
        affects the next number only; the counter restarts each academic year; the UAT's wipe restarts numbering at
        the First number.
      - The agent reads the record back with the client ("Next: …") and writes nothing here.
      - **The agent's UAT left made-up values here** (1 Dec 2026, the owner's UAT Q1 C): TRN 100000000000003
        (Raiz Learning Centre) and 100000000000004 (Raiz Global), bank "UAT TEST BANK (replace before go-live)",
        accounts 0000000001 and 0000000002, IBAN AE36 0000 0000 0000 0000 001. Every one is replaced with the
        school's before the client's UAT; the wipe does not touch settings.

## B9. E2e on the production configuration — owner and session
- [ ] A fictional staff account; the e2e journey against the production address with fictional data only.
- [ ] The fictional data wiped, with the owner's OK at the time. The method is the owner's decision of 19 Nov 2026: a
      reviewed script, `scripts/ops/wipe-test-data.ts`. It deletes every form and what it made (students, guardians,
      enrolments, fee plans, documents, every photo) and every staff record of the HR portal; masters, HR's lists, divisions, class teachers, staff accounts, the export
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
      the values as in B10. Test staff accounts are not touched: they are deleted in Authentication → Users (B10). The same wipe removes
      the UAT's payments, receipts, refunds, term entries and receipt and credit-note counters (the count line lists
      each). Owner runs it; the client gives the OK.
- [ ] Accounts set up again with the real details, by each institution's super admin. The wipe deletes the books'
      start date, opening balances and every entry, so Setup asks for them again; it keeps the accounts list, so the
      practice bank accounts and petty-cash boxes are renamed to the real ones or switched off in Setup, before the
      carry-over (B12).
      - **The directors go with the wipe**, unlike the money accounts and the categories: type them again in Setup.
        The test staff accounts stay: delete them as in B10.
      - **The go-live date cannot change once it is saved.** Read it twice before Save; a wrong one needs the wipe again,
        so it must be noticed before real data goes in.
      - **The payments import comes first or stays before that date.** The import refuses a payment received on or after
        the day Accounts started, and Accounts refuses to start on or before an imported payment; each names the rows.
      - **The opening list** takes the salary advances HR has paid out by itself: do not type them. Type "Salaries to pay"
        for a month that is not paid yet, with the month's name ("Salaries to pay, December"): a month HR finalized goes
        down when HR marks it Paid, one HR never had is paid with Add > Pay a bill.
      - **With a go-live in the middle of a month,** salaries of an earlier month finalized after it count on the go-live
        day, and take back an advance paid out since then as usual. Starting on the 1st keeps each month's cost in its month.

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
      Roles: `super_admin` (leave out `--institutions`), or with `--institutions RZG`, `RLC` or `RZG,RLC` one of `admission_officer`,
      `academic_coordinator`, `accountant`, `institution_admin`, `hr`, `teacher`, `transport_coordinator`. The script refuses a target without `--confirm <project ref>`, a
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
- [ ] Accountant accounts (Phase 2) — client names the people and their institutions; owner runs the script once per
      person with `--role accountant --institutions RZG,RLC` (or one code), as above, or invites them as below. An accountant sees Fee
      collection, the Payments log and Accounts for those institutions only and pays refunds; cancelling a receipt and the Receipts box
      belong to the super admin and the institution admin.
- [ ] Staff invited by the super admin or an institution admin (this sends email: it needs SMTP, B2): Settings → Masters → Staff access →
      "Invite staff", until HR has started; after that from the person's staff record in HR (B12a). Each signs in.

## B11. UAT — client, with the owner
- [ ] Owner: clears the test data of the building months with B9's script, before the first step (Q47).
- [ ] Client: walks `docs/runbooks/uat.md` on production with fictional data, every portal in one script: admission (sections A to I), fee
      collection (J to P), then the menu and Accounts (R), HR (S), Teachers (T), Transportation (U), the parents (V), re-registration and year
      end (W); the finish (Q) comes last. The staff of each portal walk their own section; the steps that send mail need B2's and B5's mail
      settings, both set.
- [ ] Owner: runs section P of the script (the carry-over dry run and apply on a fictional file) and then the wipe of
      B9. Advisors clean (agent, read only, asked first).

## B12. Carry-over — client's office, owner, agent
Production holds real data from here. Do it after B11's wipe. The payments import may follow go-live (the owner,
30 Nov 2026: fees start with AY 2027–2028), but before the system's first real receipt, so the receipt numbers stay
gap-free. Nothing from the client's
sheet is sent to the agent or put in a commit, a chat or a log; the filled CSV stays on the owner's computer and the
client's.
- [ ] Applications — client's officers: every pupil already issued a letter before the system is entered once for AY
      2027–2028 by manual entry, as UAT step 41: screen 4 → "+ Manual entry", on screen 5 confirm the **issued**
      admission number and the **original** admission date, set the fees, approve. Letter v1 prints that number and
      date. A pupil must be approved here before the import below can name them.
- [ ] Template — client's office: fill a copy of `ops/import-payments-template.csv` from the sheet, one row per sheet
      receipt: `admission_no`, `receipt_no` (the sheet's own tax-invoice number), `received_on` (`YYYY-MM-DD`, not
      before 1 April 2026, not after today), `amount` (whole AED), `mode` (`pos`, `cash`, `nomod`,
      `account_transfer`, `other`; `other` needs a `note`), `reference`, `note`. Only payments for AY 2027–2028;
      2026–2027 stays in the sheet. Give it to the owner over a channel only they read.
      Receipt numbers go in as they are on the sheet. Each institution's are its own: both sheets may start at 1001.
- [ ] Dry run — owner, in a new PowerShell window in the repository, on `main`, with `DATABASE_URL` and `SUPABASE_URL`
      typed as in B10 (the secret key is not needed):
      ```powershell
      pnpm exec tsx scripts/ops/import-payments.ts --file <the filled csv> --year 2027-2028 --by <the super admin's email> --confirm ajuktuguejaucjmuqvfw
      ```
      `--year` is the year's name; each payment goes into that year of its own student's institution. It writes nothing. Any fault is listed by line with "nothing was written" (an unknown admission number, no
      2027–2028 enrolment, a plan not yet approved, a receipt number repeated or already in the system, a bad date
      or mode, an amount over the student's balance); the client's office corrects the file and the owner runs it
      again until it ends "Nothing changed. Check the report against the sheet…".
- [ ] Report checked — client, with the sheet beside it: per institution the number of rows, the sum and the highest
      receipt number equal the sheet's totals; several students' terms, "imported" and "still due" equal the sheet.
      The owner sends the report to the client's super admin only; it holds names and admission numbers but no
      contact details.
- [ ] Apply — owner, once the client has said so in writing: the same line with `--apply <the number of rows>`. Run it while no one
      collects a fee (a receipt taken meanwhile could take a number the file holds; the run would then fail as a whole). All
      or nothing; the wrong count refuses. It ends "Applied n imported payments." Do not run it twice (the second run
      refuses every row). A wrong imported payment found later is cancelled by the super admin on the student's fees
      page with a reason (no credit note is made); how the right figure then goes in waits for the owner's Q8 (status);
      imported money that a fee change leaves overpaid is refunded as
      any refund. Clear the values: `Remove-Item Env:DATABASE_URL`.
- [ ] First receipt numbers — client's super admin, screen 10, each institution's Receipts box behind its 🔒: set
      "First number" to continue after the highest imported receipt number the report printed for that institution (it is
      the first number of the year today is in, 2026–2027 until 31 March 2027, and must be above every number on that year's sheet),
      Save, read "Next: …". Agent reads it back with the client; nothing else is set by the script.
- [ ] Spot check — client: three students' fees pages show the imported payments under their original numbers and
      no PDF; the Payments log's total for the day range matches the report's sum.

## B12a. The other portals' own data — client
The wipe removed what the test made in them; what it keeps is named here. After B12's applications, since buses, classes and parents hang on the
students. None of it stops admission or fee collection from starting.
- [ ] **HR** (HR, or the super admin): HR setup's holidays and short lists stayed: check them. Each person's staff record (HR → Staff), with the
      joining date, salary and papers. Then once, "Once, when HR starts" in HR setup (super admin): the logins of B10 joined to their records.
      From then on a new login starts from a staff record.
- [ ] **Classes** (coordinator): the divisions stayed; each one's class teacher and timetable, then the students allocated.
- [ ] **Accounts** (each institution's super admin): Setup with the real details, as B9 says, before the first salaries are finalized.
- [ ] **Transportation** (transport coordinator): the buses with their papers and crew, the routes, then each student who uses the bus.
- [ ] **Families** (officer), last: B2's limit on sign-ins raised, `CRON_SECRET` on GitHub (B3), three families' records checked against
      their forms; then Admission → Families → "Invite all … who have no login". They go out about 40 at a time, once an hour. Paying
      online shows only once B5's Nomod settings are there.

## B13. Staging — owner, then agent (may wait until after sign-off; ADR-030)
- [ ] Owner: creates a second Supabase project in the org "Raiz ERP" (name e.g. "Raiz ERP Staging", `ap-south-1`,
      a long random database password stored by the client) and applies the settings of B2 that matter to it
      (sign-ups off, no exposed schema). Fictional data only; never real parents.
- [ ] Owner: Vercel, the staging address and its environment variables as B5 but with the staging project's values
      (the Preview environment or a named one, never Production's), so a preview can never reach production.
- [ ] Owner: GitHub → Settings → Secrets and variables → Actions: **Variables** → `STAGING_PROJECT_REF` = the
      staging project's ref; **Secrets** → `STAGING_DB_URL` = its session pooler URL, port 5432.
- [ ] Agent: Actions → db-push → Run workflow with `target` = `staging`, `confirm` = the staging ref, apply
      unticked, read the list with the owner, then apply ticked. With the variable or secret unset the workflow
      refuses; it never falls back to production.
- [ ] Agent: records the second project in `docs/decisions.md` and `docs/architecture.md` and updates CLAUDE.md's
      "One Supabase project" rule, only once the owner has made it.

## B14. Sign-off
| Item | Signed by | Date |
|---|---|---|
| UAT script passed (every section, A to W) | client | |
| Carry-over applied and checked (B12) | client | |
| Restore drill timed | owner | |
| Backups running daily | owner | |
| Go-live: real admissions and fee collection may start | client | |

- [ ] Once signed, owner: `scripts/ops/wipe-test-data.ts` and its test are deleted through a PR: from then on every
      form and payment is real.
