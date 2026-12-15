import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// CI's "Docs only?" step and the steps it turns off (.github/workflows/ci.yml, ADR-032): the script runs as written
// on a scratch repository, and the job's steps are read from the file, so a later edit that skips checks for code fails.
const WORKFLOW = readFileSync(resolve(__dirname, "../../.github/workflows/ci.yml"), "utf8");
const job = (name: string, next: string) =>
  WORKFLOW.slice(WORKFLOW.indexOf(`\n  ${name}:\n`), WORKFLOW.indexOf(`\n  ${next}:\n`));
const steps = (body: string) => body.split("\n      - ").slice(1);
const script = () => {
  const step = steps(job("check", "e2e")).find((s) => s.startsWith("name: Docs only?"));
  if (!step) throw new Error("ci.yml no longer has the Docs only? step this test runs");
  const lines = step.slice(step.indexOf("run: |") + "run: |".length + 1).split("\n");
  return lines.map((l) => l.slice(10)).join("\n");
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ci-docs-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

// Without git's own variables: inside a git hook (the pre-commit run) GIT_DIR and GIT_INDEX_FILE point at the real
// repository, and `git init` there would turn it bare. Every git here must see only the scratch repository.
const env = { ...process.env };
for (const k of Object.keys(env)) if (k.startsWith("GIT_")) delete env[k];
const git = (...args: string[]) => {
  const r = spawnSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.test", "-c", "core.hooksPath=", ...args],
    { cwd: dir, env, encoding: "utf8" },
  );
  if (r.status !== 0) throw new Error(r.stderr);
};
const write = (path: string) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), `${path}\n`);
};

/** A base commit, then one commit changing `files` (HEAD^1 is the base, as in a PR's merge commit); the step's output. */
const scope = (files: string[], event = "pull_request") => {
  git("init", "-q");
  write("README.md");
  git("add", ".");
  git("commit", "-qm", "base");
  files.forEach(write);
  git("add", ".");
  git("commit", "-qm", "change");
  const output = join(dir, "output");
  writeFileSync(output, "");
  writeFileSync(join(dir, "step.sh"), `set -e\n${script()}\n`);
  const r = spawnSync("bash", ["step.sh"], {
    cwd: dir,
    env: { ...env, GITHUB_EVENT_NAME: event, GITHUB_OUTPUT: output },
    encoding: "utf8",
  });
  expect(r.status, r.stderr).toBe(0);
  return readFileSync(output, "utf8").trim();
};

describe("ci.yml Docs only? step", { timeout: 30_000 }, () => {
  it("a PR touching only docs/ and top-level .md files is docs only", () => {
    expect(scope(["docs/status.md", "CLAUDE.md"])).toBe("docs=true");
  });

  it("a PR touching code is not", () => {
    expect(scope(["app/page.tsx"])).toBe("docs=false");
  });

  it("a PR mixing docs and code is not", () => {
    expect(scope(["docs/status.md", ".github/workflows/ci.yml"])).toBe("docs=false");
  });

  it("a .md file below the top level is not a doc", () => {
    expect(scope(["lib/README.md"])).toBe("docs=false");
  });

  it("a run that is not a PR (main, a dispatch) always runs everything", () => {
    expect(scope(["docs/status.md"], "workflow_dispatch")).toBe("docs=false");
    expect(scope(["docs/journal.md"], "push")).toBe("docs=false");
  });
});

describe("ci.yml steps the Docs only? step turns off", () => {
  const off = "if: steps.scope.outputs.docs != 'true'";
  const check = steps(job("check", "e2e"));
  const named = (text: string) => check.find((s) => s.includes(text)) ?? "";

  it("check: the type check, integration tests and build are off for docs, lint and unit tests always run", () => {
    for (const text of ["run: pnpm typecheck", "run integration tests", "run: pnpm build"])
      expect(named(text)).toContain(off);
    // A step without a condition is just its one `run:` line.
    for (const text of ["run: pnpm lint", "run: pnpm test"]) expect(check.map((s) => s.trim())).toContain(text);
  });

  it("e2e: every step is off for docs, so the job passes rather than being skipped", () => {
    const body = job("e2e", "main-guard");
    expect(body).toContain("DOCS: ${{ needs.check.outputs.docs }}");
    expect(body).not.toMatch(/\n    if: .*docs/);
    const e2e = steps(body);
    expect(e2e.length).toBeGreaterThan(5);
    for (const step of e2e) expect(step).toContain("if: env.DOCS != 'true'");
  });
});
