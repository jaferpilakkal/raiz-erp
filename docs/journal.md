# Development journal

The trail of every change from request to merge, newest first, so that no session (on the PC or in the cloud) and no
reviewer loses the thread. `docs/status.md` says what is happening now; this file says how each change got there;
the milestone notes in `docs/roadmap.md` say what a milestone built and learned. A beginner's walk through the stages:
`docs/development-guide.md`.

## How to keep it

- One entry per branch and PR, added when the work starts, newest at the top.
- The stages, in order: **Asked → Plan → Branch → Commits → PR → CI → Review → Approved → Merged → After merge**.
- Update the entry in the same commit as the work it describes, never in a commit of its own: a bookkeeping commit
  would be a new head commit, and Codex would have to review the PR again.
- What arrives after the last push (CI result, Codex's pass, the approval, the merge commit, CI on `main`) is written
  at the start of the next branch, together with the `docs/status.md` refresh.
- Facts only: dates, commit ids, PR links, test counts, each review finding and how it was settled. Reasons for
  decisions go in ADRs (`docs/decisions.md`); what a milestone delivered goes in the roadmap notes.

## Entries

### Remote work and independent review: PR #7, branch `remote-dev-review` (ADR-016)

- **Asked** (15 Nov 2026): keep working while the PC is off, from the phone, with the same context and skills; an
  independent reviewer from another provider that loops with the coding agent until a change passes.
- **Plan** (15–17 Nov): compared a self-hosted server with a Telegram or WhatsApp bot against Claude cloud sessions,
  and Codex through the ChatGPT plan against Codex through an API key. GitHub Pro is deferred to M9 (owner: cost),
  with a pre-push hook and a CI alarm in its place. Recorded as ADR-016. Owner-requested additions on 17 Nov: this
  journal and `docs/development-guide.md`.
- **Branch**: `remote-dev-review`, cut from `main` at `cb4bebf`.
- **Commits**: `d689a90` the setup (skill copies, cloud hook, `.mcp.json`, Codex gate, pre-push hook, `main-guard`,
  docs). `d4c6517` review round 1 fixes and the cloud check's fixes. `2018d34` the round 2 fix. The next commit holds
  the round 3 fix, this journal, the guide and the handover rules.
- **PR**: [jaferpilakkal/raiz-erp#7](https://github.com/jaferpilakkal/raiz-erp/pull/7), opened 16 Nov.
- **CI**: `check` and `e2e` green on `d689a90` and later commits; `main-guard` skipped on PRs, as designed.
- **Cloud check** (16 Nov, results as a comment on #7): in the `raiz-erp` cloud environment, on this branch, 210
  unit, 86 integration and 19 e2e tests passed in about 3 minutes. It found that Docker does not start by itself and
  that the Supabase, Vercel and Google connectors were attached. Both fixed in `d4c6517`.
- **Review** (Codex):
  - Round 1 on `d689a90`: two P1s. An API failure would have read as "no findings", and the gate had no tests.
    Fixed in `d4c6517`: the gate moved to the tested `scripts/codex-gate.ts` and fails closed.
  - Round 2 on `d4c6517`: one P1. `main` has no gate script yet, so this PR could never merge itself. Fixed in
    `2018d34`: only while `main` has no gate does an approved PR run its own copy.
  - Round 3 on `2018d34`: one P1. The pre-push hook had no test. Fixed in the next commit with
    `scripts/__tests__/pre-push.test.ts` (a scratch remote; a mutation that disables the hook fails two tests).
  - Round 4: requested. This is beyond the three-round limit, so any new finding goes to the owner.
- **Approved**: pending. Approve only after Codex passes: until this PR merges, the old Auto-merge on `main` does not
  wait for Codex.
- **Merged**: pending.
- **After merge**: a new cloud session started on `main` should confirm, without manual steps, that the hook ran
  (Docker up, rules loaded), that the skills and the context7 and Playwright tools are present, and that the
  Supabase, Vercel and Google connectors are denied. Then a throwaway PR with a deliberate bug proves the whole loop:
  Codex finds it, Auto-fix repairs it, the gate turns green. Close that PR without merging.

### M4 Review and verify: PR #6, branch `m4-review-verify`

- **Plan**: roadmap M4. **Commits**: `2dd8479` build, `6a2691c` review fixes. **Review**: the
  `superpowers:code-reviewer` agent and `/security-review` (both Claude; the Codex gate did not exist yet).
  **CI** green. **Merged** 14 Nov 2026 as `cb4bebf`; CI on `main` green. Details: roadmap notes "M4" and
  "M4 review fixes".

### M3 Admission form and submissions: PR #5, branch `m3-admission-form`

- **Commits** ending with `7dcf456` (review fixes). **Review**: an independent Claude review. **Merged** 13 Nov 2026
  as `4db2830`; CI on `main` green. Details: roadmap notes "M3" and "M3 review fixes".

### M2 Masters: PR #4, branch `m2-masters`

- **Merged** 13 Nov 2026 as `cb703e4`; CI on `main` green. Details: roadmap note "M2".

### M1 Fee engine: PR #3, branch `m1-fee-engine`

- **Merged** 13 Nov 2026 as `19c2f66`; CI on `main` green. Details: roadmap note "M1".

### Ship flow (auto-merge after approval): PR #2, branch `ci-auto-merge` (ADR-014)

- **Merged** 13 Nov 2026 as `975774e`. From here on, PRs merge through the Auto-merge workflow.

### M0 Skeleton: PR #1, branch `m0-skeleton`

- **Merged** 12 Nov 2026 as `4d6a883`; the first CI on `main` (with `e2e`) passed. Details: roadmap note "M0".
