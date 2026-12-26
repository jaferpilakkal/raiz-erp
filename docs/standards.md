# Engineering standards

Security, coding, testing and review rules for RAIZ ERP. CLAUDE.md lists the ones that never bend; this file is the
full set. "Must" is a gate; "should" is the default unless a documented reason exists.

## 1. Security

### 1.1 Authentication and sessions
- Staff only, Supabase Auth email + password via `@supabase/ssr`; cookies httpOnly, Secure, SameSite=Lax. Never store
  tokens in localStorage. Never implement a custom password store.
- Password policy: minimum 12 characters, leaked-password protection on. Invites by the super admin only; no public
  sign-up route exists (there is no `/signup`).
- Deactivation must take effect on the next request (`requireUser` checks `user_profile.is_active`).
- Sign-out must clear the Supabase session server-side.

### 1.2 Authorization
- `authorize()` before every read of institution-scoped data and every write. Default deny: an unknown action throws.
- Institution scope comes from the server (`staff_access`), never from a client-supplied institution id alone;
  client-supplied ids are checked against the scope.
- Tests: the role × action matrix; the "no unguarded action" test that fails when an exported server action lacks a
  call to `authorize`.

### 1.3 Data access
- Server-only (ADR-002). No `createBrowserClient` queries against tables. RLS enabled on every table, zero policies;
  `public` schema not exposed through the Data API. CI runs the Supabase security advisor against the local stack
  and fails on `rls_disabled_in_public`.
- Service role key, database URL and Sentry auth token only in server env. A test greps the client bundle for
  `SERVICE_ROLE` and the DB host and fails on a hit.
- All SQL through Drizzle's query builder or the `sql` tagged template with parameters. String concatenation into
  SQL is forbidden, including for `ORDER BY` (use an allow-list).

### 1.4 Input validation and output handling
- zod at every trust boundary: server actions, route handlers, environment variables, file uploads, CSV import
  (slice 8). Validate shape, length, enum membership, phone and Emirates ID formats; trim strings; reject unknown keys.
- React escapes by default. `dangerouslySetInnerHTML` is forbidden. PDF templates render text nodes only.
- IDs from the client are UUIDs validated by zod before use; never trust record ownership from the client.
- CSRF: server actions are same-origin by framework design; the only mutating route handlers are document routes
  that are `GET` and side-effect-free except an optional cache write. Any future `POST` route handler must verify the
  `Origin` header and the session. The one exception is `/api/bus-position` (ADR-058), which a bus's phone calls: it reads
  no cookie, so there is nothing to forge, and its code, checked by hash, is all it has; its body is capped at 4 KB, it is
  rate-limited by address and by code, and every refusal is the same 404 (429 past a limit).

### 1.5 Files and uploads
- Photos: accept only JPEG/PNG/WebP by sniffing bytes (not extension), ≤ 2 MB, re-encode with `sharp` to JPEG ≤ 800px,
  which strips EXIF/GPS metadata; store under a server-generated path. Serve via signed URLs (5 min) only.
- Letterhead and logo uploads (super admin only) follow the same rule, plus SVG is refused (script risk).

### 1.6 Sensitive data and privacy (UAE PDPL applies)
- Collect only what the form needs. Sibling search returns the minimal fields. Emirates IDs are masked in lists.
- No PII in logs, error reports, analytics, URLs or query strings. Exports (CSV) are a staff action that is audited.
- Kept on a device by the app: only the parent's half-filled admission form (`lib/applications/draft.ts`), typed answers
  alone and no file, in that browser's local storage; removed when that form is sent (never another child's, begun since
  in a second tab), on "Start again" and after seven days. Nothing on a staff screen is ever kept on a device.
- Rejected applications and their photos are purged after the agreed retention (requirements §6 Q10) by a scheduled
  job added at M9. Deleting a student is not a feature; withdrawal is.
- Seeds, tests, docs and screenshots use fictional people only.

### 1.7 Database integrity
- Every rule that can be a constraint is one: unique, check, FK, composite FK, partial unique index (data-model §5).
- Every multi-step write is one transaction via `withActor`. Status changes use `UPDATE … WHERE status = <expected>`
  (or `FOR UPDATE`) so concurrent clicks cannot double-apply.
- Optimistic concurrency on lock-switch saves (`version` column).
- Migrations are forward-only, reviewed, applied by CI to production after local reset + tests pass.

### 1.8 Secrets and dependencies
- `.env*` git-ignored; `.env.example` has placeholders only. Rotation: service role key and DB password rotate when a
  developer leaves or on any suspected leak; procedure in `architecture.md` §10.
- `pnpm audit --prod` in CI (fails on high/critical); Dependabot weekly; dependencies pinned (exact versions in
  package.json, lockfile committed). New dependencies need a line in `architecture.md` §13.

### 1.9 Error exposure and logging
- Users see messages, never stack traces or SQL. Production error pages are generic; details go to Sentry.
- Structured logs without PII; request ids propagate to Sentry events.

### 1.10 Backup and recovery
- As in `architecture.md` §12. A milestone is not "live" until a restore has been rehearsed.

## 2. Coding conventions
- TypeScript `strict`, `noUncheckedIndexedAccess`, no `any` (use `unknown` + zod). ESLint (next config) + Prettier;
  both run in CI and in a pre-commit hook (`simple-git-hooks` or `lefthook`, chosen at M0).
- Naming: tables and columns `snake_case`; TS `camelCase`; components `PascalCase`; files `kebab-case.ts` except
  components (`LockSection.tsx`). Route segments follow the wireframe's nouns: `submissions`, `applications/[id]`,
  `divisions`, `students`, `masters`.
- Money: `number` integers named with the unit (`amountAed`, `monthlyFeeAed`). Formatting only in
  `lib/format.ts` (`formatAed(9655) → "9,655"`). Dates: `date` columns as ISO strings, `timestamptz` as `Date`,
  display through `lib/format.ts` in Asia/Dubai.
- Server actions are thin (validate → authorize → workflow → result). Workflows own transactions and return
  `Result<T, DomainError>`; they throw only on bugs.
- Enums live once in `lib/db/schema` and are re-exported for zod; no string literals for statuses or roles elsewhere.
- UI: shadcn/ui primitives; every changeable section is a `LockSection` (props: title, locked record view, form view,
  `onSave` action, `version`). No component, label, route or test id contains the word "edit" (ESLint rule +
  Playwright sweep). Forms use react-hook-form with the shared zod schema; errors shown inline.
- Accessibility baseline: labelled inputs, keyboard-operable lock switch with `aria-label="Unlock section"` /
  `aria-pressed`, focus management on unlock, colour never the only signal.
- Comments explain *why*; the "why" of a business rule links to requirements §4.x. Shortcuts carry
  `// shortcut: <limit>, <when to upgrade>`.
- UI look: `docs/design-system.md` (ADR-018). Semantic colour tokens (`bg-primary`, `text-muted-foreground`, …),
  statuses through `StatusBadge`; no raw palette values in new code; nothing scrolls sideways at 375 px, neither the page nor a box in it (`tests/e2e/phone.spec.ts`).
- No feature flags, no i18n, no theme switching or dark mode in Phase 1. English only.

## 3. Testing expectations (ADR-013)
- Unit tests next to the module (`__tests__`), integration tests in `tests/integration`, e2e in `tests/e2e`.
- Test-first for `lib/fees`, `lib/authz`, `lib/workflows/transitions` and every workflow: write the failing test from
  the acceptance criterion in `docs/roadmap.md`, then the code.
- Fixtures are fictional and built by small factories (`tests/factories.ts`), not copied JSON dumps.
- Integration tests reset the database per file (`supabase db reset` once per run; truncate between files) and run
  with the same migrations as production.
- A migration PR must include: generated SQL, a local reset passing, integration tests for new constraints, advisor
  check clean.

## 4. Review standards
- Every milestone ends with a code review (the `superpowers:code-reviewer` agent or `/code-review high`) against the
  milestone's acceptance criteria and this file; findings are fixed before the milestone is marked done.
- Security-relevant changes (auth, authz, uploads, document access, migrations touching PII tables) get an
  additional `/security-review` pass.
- Reviewers check: scope matches the wireframe; no "edit" wording; money integers; authorize present; transaction
  boundaries; tests present and meaningful; docs updated.
- Every PR also gets an independent review from OpenAI Codex (rules: AGENTS.md "Code Review Rules"); a PR merges
  only after Codex reviewed its latest commit without findings (ADR-016, review loop in `docs/workflow.md` §10).

## 5. Definition of done (per task and per milestone)
1. Behaviour matches the wireframe screen(s) and the acceptance criteria in `docs/roadmap.md`.
2. `pnpm typecheck`, `pnpm lint`, `pnpm test` pass; `pnpm test:int` passes when the database or workflows changed;
   e2e passes for milestones that complete a user-visible step.
3. New logic has tests; fee changes keep every golden green.
4. Schema changes: migration generated, `pnpm db:reset` clean, advisors clean, `docs/data-model.md` updated if the
   design changed.
5. Verified in the browser (built-in browser pane or Playwright) for UI work, with a screenshot in the PR; at 375 px
   wide and at a short window (1536 × 600), where every pinned part and dialog must scroll to its last control
   (`docs/design-system.md` → Principles, "Everything can be reached, any height").
6. `docs/status.md` updated; `docs/decisions.md` has an ADR if a decision was made; `CLAUDE.md` map updated if a
   folder was added.
7. Nothing claimed as working that was not run.
8. Money (Phase 2 on): the invariant "money held = receipts − refunds" holds for every enrolment after every new
   workflow (a test); the collection goldens and the VAT goldens (ADR-025) stay green; money tables refuse updates and
   deletes (a test against the trigger); a new receipt or credit-note path is tested with two writers at once
   (ADR-027).
9. Phase 2 work keeps every Phase 1 test green. Each milestone is tried on production (test data only until
   Release 1 goes live) once it has merged: by the agent's live check (`docs/workflow.md` §2, ADR-034), and by the
   owner whenever they like; a problem either finds is fixed by a follow-up PR before the next milestone merges.
10. A stage of the work order (`docs/plans/stage-<n>.md`): its plan has passed the audit before it is built (no plan waits for the owner's yes: the owner, 21 Dec 2026), and
    the finished stage has passed it again (`docs/audits/agreed-2026-12.md` → The audit).

## 6. CI gates (GitHub Actions, on GitHub's runners: ADR-032)
`lint` → `typecheck` → `unit` → `build` → `integration` (Supabase CLI stack) → `advisors` → `audit` on every push;
`e2e` on every PR, `main` and release tags; `migrate-prod` manual approval job on tags. A red gate blocks merge to
`main`: PRs merge only through the `Auto-merge` workflow (label `approved` + `check` and `e2e` green + Codex passed,
ADR-014, ADR-016). Nobody pushes to `main`: the pre-push hook refuses it and CI's `main-guard` opens an issue if it
happens anyway.
