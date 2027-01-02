# How development works on RAIZ ERP

_A beginner's guide: how an idea becomes working software, who does each step, and what every word means.
The rules behind it are in `docs/workflow.md` and `docs/standards.md`; the history of each change is in
`docs/journal.md`._

---

## 1. The short version

Every change, however small, travels the same road:

```
 idea ──► plan ──► branch ──► tests + code ──► commits ──► push ──► pull request (PR)
                                                                         │
            ┌────────────────────────────────────────────────────────────┘
            ▼
     CI checks (robot tests) ──► Codex review (second opinion) ──► fixes, repeat until both pass
                                                                         │
            ┌────────────────────────────────────────────────────────────┘
            ▼
     your approval ──► merge into main ──► record what happened ──► next change
```

Nothing reaches the main copy of the code until three things are true: the robot checks pass, an independent
reviewer from another company finds no serious problem, and **you** approve.

---

## 2. Who does what

| Who | What it is | Its job here |
|---|---|---|
| **You** (the owner) | The person responsible for the project and the client | Decide what gets built, answer business questions, approve each change |
| **Claude Code** | An AI coding agent from Anthropic | Plans, writes code and tests, fixes problems, keeps the records. Runs on your PC or in the cloud |
| **Codex** | An AI reviewer from OpenAI, a different company | Reads every change and reports serious problems. It never writes the code it reviews |
| **GitHub** | The website where the code lives (`jaferpilakkal/raiz-erp`) | Keeps every version, hosts pull requests, runs the robots |
| **GitHub Actions** | GitHub's robot that runs scripts | Runs the checks (CI) and the Auto-merge workflow |
| **Runner** | The machine a GitHub Actions job runs on | Every job runs on GitHub's machines, free for a public repository (ADR-032) |
| **Vercel** | A hosting service | Builds a preview website for each pull request; later hosts the live site |
| **Supabase** | The database service | Stores the school's data. During development a private copy runs on the developer's machine |

---

## 3. Words you will see

### Code and its history

- **Repository (repo)**: the project folder plus its complete history. Ours lives on GitHub; every computer that
  works on it has a copy, called a **clone**.
- **Commit**: a saved snapshot of changes, with a message saying what changed and why. Each commit has an id like
  `d4c6517` (the **commit hash**). You can always go back to any commit.
- **History** (or log): the list of commits, oldest to newest.
- **Branch**: a separate line of work. Making a branch is like photocopying the project so you can work on the copy
  without disturbing the original. Each change gets its own branch, named after it (`m4-review-verify`).
- **main**: the main branch, the official version of the code. Only reviewed and approved work goes in. The live site
  will be built from it.
- **Push**: sending your new commits from your computer up to GitHub.
- **Pull** (or fetch): bringing commits from GitHub down to your computer.
- **Diff**: the difference between two versions, shown as lines added (green, `+`) and removed (red, `-`).
- **Merge conflict**: two people changed the same lines in different ways; a person or an agent must choose.

### Reviewing and merging

- **Pull request (PR)**: a request to bring a branch into `main`. It is a web page on GitHub with the description of
  the change, every commit, the diff, the robot results and the review comments. It is where the change is discussed.
- **Code review**: someone other than the author reads the change looking for mistakes. Here that is Codex, plus your
  own look.
- **Finding**: a problem a reviewer reports. Codex grades them: **P0** is critical (a security hole, lost data, wrong
  money); **P1** is serious (a real bug, or a broken project rule); **P2** is a suggestion. On GitHub, Codex reports
  only P0 and P1, so every finding it posts must be dealt with.
- **Thread**: one finding plus the replies under it.
- **Label**: a tag on a PR. The label `approved` is how your approval is recorded.
- **Merge**: bringing a branch's commits into `main`. Afterwards `main` contains the change.
- **Merge commit**: the commit that records a merge. Example: `cb4bebf` is the merge of M4.
- **Auto-merge**: our robot (the "Auto-merge" workflow) that merges a PR by itself as soon as every condition is met,
  so nobody has to press the button.
- **Gate**: a condition that must be true before something may happen. The merge gate here: label `approved`, CI
  green, and Codex has reviewed the latest commit without findings.

### Checking that code works

- **Test**: a small program that runs our code and checks the result. If the result is wrong, the test fails.
  - **Unit test**: checks one small piece alone, for example the fee calculation. Fast; we have about 220.
  - **Integration test**: checks pieces working together with a real (local) database. We have 86.
  - **End-to-end (e2e) test**: a robot opens a real browser and uses the app as a person would: signs in, fills the
    form, clicks the buttons. We have 19.
  - **Golden test**: a test whose expected answers come from the client, for example the fee figures from the FEE
    QUOTATIONS sheet. If the code disagrees with the client's numbers, it fails.
- **Lint**: an automatic style and mistake checker for code (it also forbids the word "edit" in the app's text).
- **Typecheck**: checks that every value is used as the right kind of thing, for example a number where a number is
  expected. It catches many bugs before the code runs.
- **Build**: turning the source code into the website that actually runs.
- **Coverage**: how much of the code the tests exercise. The fee engine must be covered 100%.
- **CI (continuous integration)**: on every push, a fresh robot computer at GitHub downloads the code and runs lint,
  typecheck, all tests and the build. "Continuous" because it happens on every change, not once at the end.
- **Check**: one CI job, shown on the PR with a green tick (passed) or a red cross (failed). Ours are `check` (lint,
  typecheck, unit and integration tests, build) and `e2e` (browser tests).
- **Green / red**: passed / failed.

### Safety

- **Hook**: a script that runs automatically when something happens.
  - **pre-commit hook**: before every commit, it checks formatting and runs lint, typecheck and unit tests. A commit
    that breaks them is refused.
  - **pre-push hook**: before every push, it refuses any push straight to `main`.
  - **Session hook**: when a cloud session starts, it installs everything, starts Docker and loads the working rules.
- **main-guard**: a CI job that raises an alarm (a GitHub issue that notifies you) if anything reaches `main` without
  going through Auto-merge.
- **Secret**: a password or key. Secrets never go into the code, the chat or the cloud environment.
- **Migration**: a numbered script that changes the shape of the database (a new table or column). The database is
  changed only through migrations, so every copy (yours, CI's, production) ends up identical.
- **RLS (row-level security)**: a database lock that stops anyone reading the tables directly from the internet. It is
  on for every table, and all data goes through the server.
- **Fictional data**: all names and numbers in tests and examples are invented. Real parents' data never goes in.

### Planning and records

- **Wireframe**: the agreed drawing of every screen (`docs/wireframes/`). We build what is drawn, nothing more.
- **Milestone (M0 … M9)**: a slice of the project, for example "M5 Fees and approve". Each has a **Done means**: the
  acceptance criteria, the tests that prove it is finished (`docs/roadmap.md`).
- **ADR (architecture decision record)**: a short note of a technical decision, with why and what else was
  considered (`docs/decisions.md`).
- **Status file** (`docs/status.md`): what is done, what is in progress, what is next, and what is waiting for you.
- **Journal** (`docs/journal.md`): the trail of each change: request, plan, commits, PR, CI, review rounds, merge.

### Working remotely

- **Cloud session**: Claude Code running on a computer at Anthropic instead of your PC. It keeps working when your
  PC is off, and you chat with it from the Claude phone app or claude.ai/code.
- **Environment**: the settings of that cloud computer: which websites it may reach, with no passwords stored.
- **Remote Control**: driving a session that runs on your PC from your phone. The PC must stay on.
- **Continue in cloud / teleport**: moving a conversation from the PC to the cloud, or from the cloud back to the PC.
- **Auto-fix**: Claude watches a PR and fixes failed checks and review findings by itself.
- **Connector / MCP server**: a plug that gives the agent a tool, such as a database, Google Sheets or a docs search.
  Risky connectors are blocked in the cloud.
- **Skill**: a written method the agent follows, such as "write the test first" or "find the root cause before
  fixing". Your account's plugins bring most of them to the cloud too; the repo carries copies of the rest.

---

## 4. The journey of one change, step by step

### Step 1: Decide what to build (you)

Work comes from the roadmap, one milestone at a time, or from you directly. You give the go-ahead, for example
"merge and start M5". Business questions (a fee rule, a field on a form) are yours to answer; technical choices are
the agent's, recorded as ADRs.

### Step 2: Read the context (agent)

Every session, on the PC or in the cloud, starts the same way. It reads `CLAUDE.md` (the rules), `docs/status.md`
(where we are) and the newest entry of `docs/journal.md` (how we got here). If a branch is in progress, it switches
to that branch first. This is how no context is lost between sessions, computers or days.

### Step 3: Plan (agent; you approve scope changes)

For anything bigger than a small fix, the agent writes a short plan: the steps, the tests that will prove each one,
and the milestone's "Done means". You are asked only when the plan changes scope, the database design or security.
The journal gets a new entry (Asked, Plan).

### Step 4: Create a branch (agent)

A new branch is cut from `main`, for example `m5-fees-approve`. Everything for this change happens there; `main`
stays untouched and safe.

### Step 5: Write tests first, then the code (agent)

For money, permissions and workflows, the failing test is written first, from the acceptance criterion, and then
just enough code to make it pass. This proves the test can catch the problem, and that the code solves it.

### Step 6: Commit (agent; the pre-commit hook checks)

Work is saved in small commits with clear messages. Before each commit, the pre-commit hook runs formatting, lint,
typecheck and unit tests. If anything fails, the commit is refused and the agent fixes it first.

### Step 7: Check it really works (agent)

Before showing anyone, the agent runs the full "Definition of done" (`docs/standards.md`): all test suites, the
local database rebuilt from migrations, and the screen tried in a real browser (with a screenshot for UI work).
Nothing is called done that was not actually run.

### Step 8: Push and open a pull request (agent)

The branch is pushed to GitHub and a PR is opened. Its description says what was built, how it was checked (test
counts, screenshots), and what was not checked. The pre-push hook makes sure nothing goes straight to `main`.

### Step 9: CI runs the checks (robot)

GitHub Actions starts automatically: `check` (lint, typecheck, unit and integration tests with a fresh database,
build) and `e2e` (browser tests), on GitHub's machines, free since the repository is public (ADR-032). Vercel builds a preview of the site. Results appear on the PR as ticks or crosses,
usually within a few minutes.

### Step 10: Codex reviews (independent reviewer)

Codex, from OpenAI, reads the change. It knows the project's rules (`AGENTS.md` points it to `CLAUDE.md`, the
standards, the plan in the journal and the milestone's "Done means"). It either reacts with a thumbs-up (no serious
problem) or posts findings on the exact lines. Because it comes from a different company and has no part in writing
the code, its opinion is genuinely independent.

### Step 11: The fix loop (agent and Codex)

For every failed check or finding, the agent finds the root cause, fixes it, adds a test where the problem showed a
gap, pushes, replies on the finding's thread, and asks Codex to look again (a comment `@codex review`). This repeats
until CI is green and Codex has no findings on the latest commit.

Two safety rules apply:

- The agent may never "pass" by weakening a test, the robots or the review rules.
- After three rounds on one PR, it stops and asks you. Two AIs should not argue forever, and a stubborn finding
  usually means a decision only you can make.

### Step 12: Your approval (you)

When everything is green, look at the PR on GitHub (phone or PC) and check four things:

1. The description matches what you asked for.
2. CI shows green ticks.
3. Codex's latest result is a thumbs-up, or "no major issues", on the latest commit.
4. Anything touching `.github/`, the merge gate, the hooks or the rules is something you understand.

Then say "approved" to the agent, or add the label `approved` on the PR page. Approval covers fixes that turn things
green; for any change of scope the agent must ask again.

### Step 13: Merge (robot)

The Auto-merge workflow checks the gate (label, CI, Codex on the latest commit) and merges. It then runs CI on
`main` again, to be sure the combined code still passes. If anything ever reaches `main` another way, `main-guard`
raises an alarm.

### Step 14: Record and move on (agent)

The journal entry gets the merge commit and the results; `docs/status.md` moves the work to "Done"; the milestone gets
a short note in the roadmap. These records are written at the start of the next branch, because `main` itself is
never changed directly. Then the next change starts again at step 1.

---

## 5. Working from your phone or your PC

- **PC on, you away**: use Remote Control. Your phone drives the very same session, with everything available.
- **PC off**: use a cloud session (the Code tab of the Claude app, environment `raiz-erp`). It starts from GitHub,
  reads the status and the journal, and switches to the branch in progress.
- **The handover rule**: before switching, the side that stops commits and pushes, and updates the status and the
  journal. The side that starts pulls first. Work on one branch in one place at a time.
- **Moving a conversation**: "Continue in cloud" (PC to cloud) carries a summary of the conversation. Teleport (cloud
  to PC) carries the whole conversation. The files carry everything else.
- **Switching mid-task**: switch at a green point, when the current small step is finished and the pre-commit checks
  pass. Before you switch, the agent updates the status ("In progress": the branch and the exact next step) and the
  journal, then commits and pushes. Then press "Continue in cloud": the cloud session gets the branch and a summary of
  the conversation, and starts by reading the status and the journal. If you must switch while tests are failing, say
  so plainly; only then may the agent make a work-in-progress commit that skips the checks. The next session fixes it
  first, and such a commit never goes into an open pull request. Back at the PC: teleport, or start a new session
  that reads the status and the journal.
- **Push after every commit**: the agent commits at each green step and pushes it straight away, and keeps the plan
  in the repo (`docs/plans/M<n>.md`, ticked task by task), so a cloud session can carry on from GitHub alone if the PC
  dies. The robot checks (CI) run for pull requests and `main` only; before a pull request exists, only the checks on
  the PC run.
- **If the PC goes off unexpectedly**: on the phone, open the Claude app → Code, start a new session on `raiz-erp` in
  the `raiz-erp` environment, and say: "The PC session on M<n> stopped unexpectedly. Read docs/status.md, the journal
  and docs/plans/M<n>.md, switch to the branch, check the last commit is green, and continue from the first unticked
  task."
- **Back on the PC after that**: stop the old session on the PC before it carries on (if the PC was only asleep, it
  may wake up and continue). Ask the agent to check the old copy for unsaved leftovers, compare them with what the
  cloud did, and keep or drop them. Git refuses to push from an out-of-date copy, so nothing is overwritten silently.

---

## 6. Safety rails: what cannot go wrong quietly

| Risk | What stops it |
|---|---|
| Code reaching `main` unchecked | Pre-push hook refuses; Auto-merge is the only door; `main-guard` raises an alarm |
| Merging code with a serious problem | Codex reviews every PR; the gate waits until the latest commit passes |
| The gate itself being weakened by a PR | The gate's code always comes from `main`, and Codex points out changes to it |
| An API hiccup letting a PR through | The gate treats any error as "wait", never "pass" |
| An agent touching the production database | Rules forbid it; in the cloud the Supabase connector is blocked; no keys are stored there |
| Real parents' data leaking | Fictional data only; the Google connectors are blocked in the cloud |
| Two AIs looping forever | Three review rounds, then you decide |
| Your approval being skipped | Nothing merges without the `approved` label |

Known gap until go-live (M9): on GitHub's free plan, a direct push to `main` is reported, not prevented. GitHub Pro
(about USD 4 a month) closes it and is planned for M9.

---

## 7. What you do, and what you never need to do

You do:

- Give the go-ahead for each milestone and answer the client and business questions in `docs/status.md`.
- Approve each PR after the four checks in step 12.
- Read anything the agent brings to you: a decision, a cost, a stubborn review finding.

You never need to:

- Write or merge code by hand, or run the tests yourself. The robots and the agent do this and show the evidence.
- Paste passwords or keys into a chat. If something needs one, you type it into the service's own settings page.

---

## 8. When something looks stuck

| What you see | What it means | What to do |
|---|---|---|
| PR approved but not merging | A check is red, or Codex has not reviewed the latest commit, or it found something | Open the PR: fix red checks; if Codex is silent, comment `@codex review` |
| Codex keeps finding new things | The loop reached its limit | The agent stops and asks you; decide, or ask it to explain |
| A GitHub issue "Direct push to main" | Something reached `main` outside Auto-merge | Ask the agent to check the commit and revert it through a PR if it should not be there |
| A cloud session cannot start the database | Docker did not start | Ask it to run the hook again (`.claude/hooks/cloud-session-start.sh`) or `dockerd &` |
| A cloud session does not know what is going on | It skipped the context step | Ask it to read `docs/status.md` and the journal, and switch to the branch in progress |

---

## 9. A real example: PR #7

PR #7 set up this very process. It went through every step above:

1. **Asked**: work with the PC off, with an independent reviewer.
2. **Plan and decision**: ADR-016.
3. **Branch**: `remote-dev-review`.
4. **Commits** (`d689a90` and the fixes after it), then **pushed**, and the **PR** was opened.
5. **CI**: green.
6. **A cloud session** ran all 315 tests in the cloud and found two problems.
7. **Codex review**: three rounds found four real problems in the new merge gate and hook. Each was fixed with a test
   that proves it, and the reply recorded on its thread.
8. **Approval, merge, and the after-merge checks**: in progress.

The full trail is the first entry in `docs/journal.md`.

---

## 10. Try the app yourself

Everything runs on your PC, with fictional data only. In a terminal, in `C:\Users\jafer\Client Projects\raiz-erp`
(on `main`, or on the branch you want to try):

1. Start **Docker Desktop** and wait until it says it is running. Then start the local database:
   `pnpm exec supabase start`.
2. `pnpm db:reset` gives you the latest tables and the sample data (both institutions, the fee structure, a few
   pupils, five staff accounts). It wipes only the local database on your PC, never anything online.
3. `pnpm dev`, then open http://localhost:3000. `/apply` is the parent form (no sign-in); `/login` is for staff.
   (The first time, `pnpm install` comes before this, and the agent creates the git-ignored `.env.local` file.)
4. Staff accounts: `admin@raiz.test` (super admin), `officer@raiz.test` (Raiz Global), `officer.lc@raiz.test` (Raiz
   Learning Centre), `officer.both@raiz.test` (both) and `coordinator@raiz.test`. The password is in
   `supabase/seed.sql`.

A short tour:

- `/apply`: fill the form for the sample pupil Aisha Rahman (born 14 May 2014) at Raiz Learning Centre, GRADE-7,
  re-registration, admission number `RZ-2024-118`, with an elder sibling. Note the reference it shows.
- Sign in as `officer.lc@raiz.test`. The form is on the dashboard: **Review** it. Confirm grade, type, admission
  number and date, then **Continue to fees**. Search the sibling (`Omar`) and mark it Verified.
- **Fees** tab: switch the 🔒 on, change the uniform to 0, add an officer discount ("Staff child", 5%, AED 100), save.
  Then **Approve**.
- **Letter** tab: the admission letter appeared by itself as v1. Download the PDF or print it. Then go back to Fees,
  switch the 🔒 on, change the books fee and save: the Letter tab now shows v2, and v1 is still in the history.
- As `admin@raiz.test`: **Masters** → institutions, where the logo and letterhead are set (they print on the letter).
- Still as the super admin, **Accounts** → Settings starts the books. Then **Add** (pick a form: the journal entry it
  will save stands beside it) and **Pending settlement**. The words on these screens are the owner's list,
  `docs/design/accounts-sheets/README.md` §5; `pnpm test` fails if an old one comes back.

One caveat: while a coding session runs the integration tests, the shared local database is reset under you, so
your sample data changes and you may have to sign in again. The automated browser tests use their own port (3100),
so they never touch your `pnpm dev` on 3000.
