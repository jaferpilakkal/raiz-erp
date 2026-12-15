import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The merge step of .github/workflows/auto-merge.yml, run as written with a stub `gh` (ADR-016): a run that loses a
// race to a concurrent run ("Merge already in progress") must succeed, and only once the PR really is merged.
const WORKFLOW = readFileSync(resolve(__dirname, "../../.github/workflows/auto-merge.yml"), "utf8");
const START = 'if ! gh pr merge "$PR" --merge; then';
const END = 'gh workflow run ci.yml --ref "$base"';
const step = () => {
  const from = WORKFLOW.indexOf(START);
  const to = WORKFLOW.indexOf(END, from);
  if (from < 0 || to < 0) throw new Error("auto-merge.yml no longer has the merge step this test runs");
  const lines = WORKFLOW.slice(WORKFLOW.lastIndexOf("\n", from) + 1, to + END.length).split("\n");
  const indent = lines[0].length - lines[0].trimStart().length;
  return lines.map((l) => l.slice(indent)).join("\n");
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "auto-merge-"));
  // gh: logs its arguments; `pr merge` exits with $MERGE_EXIT, `pr view` prints $BASE, the merge commit and head, or
  // $STATE; `api` prints the merge commit's first parent ($PARENT, failing when empty) or how far the head is behind it
  // ($BEHIND). sleep: returns at once. Both executable, or Linux falls through to the real gh on PATH (as on CI's runners).
  writeFileSync(
    join(dir, "gh"),
    '#!/bin/bash\necho "$*" >> "$LOG"\n' +
      'case "$1 $2" in\n  "pr merge") exit "${MERGE_EXIT:-0}" ;;\n' +
      '  "pr view") case "$*" in *baseRefName*) echo "$BASE" ;; *mergeCommit*) echo "m1 h1" ;; *) echo "$STATE" ;; esac ;;\n' +
      '  "api repos/o/r/commits/m1") [ -n "$PARENT" ] || exit 1; echo "$PARENT" ;;\n' +
      '  "api repos/o/r/compare/p1...h1") echo "$BEHIND" ;;\nesac\n',
    { mode: 0o755 },
  );
  writeFileSync(join(dir, "sleep"), "#!/bin/bash\nexit 0\n", { mode: 0o755 });
  writeFileSync(join(dir, "step.sh"), `set -e\n${step()}\n`);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const VIEW_BASE = "pr view 9 --json baseRefName --jq .baseRefName";
const CHECK_TREE = [
  'pr view 9 --json mergeCommit,headRefOid --jq "\\(.mergeCommit.oid) \\(.headRefOid)"',
  "api repos/o/r/commits/m1 --jq .parents[0].sha",
  "api repos/o/r/compare/p1...h1 --jq .behind_by",
];
const run = (env: { MERGE_EXIT: string; STATE: string; BASE?: string; PARENT?: string; BEHIND?: string }) => {
  const log = join(dir, "gh.log");
  writeFileSync(log, "");
  // No GitHub credentials reach the step: if a stub were ever missed, a real gh could not act on a real PR.
  const clean = { ...process.env };
  for (const k of ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN"]) delete clean[k];
  const r = spawnSync("bash", [join(dir, "step.sh")], {
    env: {
      ...clean,
      BASE: "main",
      PARENT: "p1",
      BEHIND: "2",
      GH_REPO: "o/r",
      ...env,
      PR: "9",
      LOG: log,
      GH_CONFIG_DIR: dir,
      PATH: `${dir}${delimiter}${process.env.PATH}`,
    },
    encoding: "utf8",
  });
  return { status: r.status, calls: readFileSync(log, "utf8").split("\n").filter(Boolean) };
};

describe("auto-merge.yml merge step", { timeout: 30_000 }, () => {
  it("merges, then starts CI on main when main had moved past the PR", () => {
    const r = run({ MERGE_EXIT: "0", STATE: "OPEN" });
    expect(r.status).toBe(0);
    expect(r.calls).toEqual(["pr merge 9 --merge", VIEW_BASE, ...CHECK_TREE, "workflow run ci.yml --ref main"]);
  });

  it("a PR into a long-lived branch starts CI on that branch, not on main (ADR-043)", () => {
    const r = run({ MERGE_EXIT: "0", STATE: "OPEN", BASE: "accounts" });
    expect(r.status).toBe(0);
    expect(r.calls).toEqual(["pr merge 9 --merge", VIEW_BASE, ...CHECK_TREE, "workflow run ci.yml --ref accounts"]);
  });

  it("merges without a second CI run when the head already contained main (ADR-032)", () => {
    const r = run({ MERGE_EXIT: "0", STATE: "OPEN", BEHIND: "0" });
    expect(r.status).toBe(0);
    expect(r.calls).toEqual(["pr merge 9 --merge", VIEW_BASE, ...CHECK_TREE]);
  });

  it("still starts CI on main when the merge commit cannot be read", () => {
    const r = run({ MERGE_EXIT: "0", STATE: "OPEN", PARENT: "", BEHIND: "0" });
    expect(r.status).toBe(0);
    expect(r.calls.at(-1)).toBe("workflow run ci.yml --ref main");
  });

  it("a merge refused because another run merged it first succeeds, and leaves CI on main to that run", () => {
    const r = run({ MERGE_EXIT: "1", STATE: "MERGED" });
    expect(r.status).toBe(0);
    expect(r.calls).toEqual(["pr merge 9 --merge", "pr view 9 --json state --jq .state"]);
  });

  it("a merge refused for any other reason fails once the PR stays unmerged", () => {
    const r = run({ MERGE_EXIT: "1", STATE: "OPEN" });
    expect(r.status).toBe(1);
    expect(r.calls.filter((c) => c.startsWith("pr view"))).toHaveLength(6);
    expect(r.calls.filter((c) => c.startsWith("workflow run"))).toEqual([]);
  });
});
