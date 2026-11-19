import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const script = resolve(__dirname, "../new-branch.mjs");
// Git hooks (pre-commit runs this test) export GIT_DIR, GIT_INDEX_FILE and friends. If they leaked into the commands
// below, `git init --bare` and `git push` would act on the real repository instead of the temporary one.
const env = { ...process.env };
for (const k of Object.keys(env)) if (k.startsWith("GIT_")) delete env[k];
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.test", ...args], {
    cwd,
    encoding: "utf8",
    env,
  }).trim();

let root: string;
let work: string;
let originTip: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "new-branch-"));
  const origin = join(root, "origin.git");
  work = join(root, "work");
  const other = join(root, "other");
  mkdirSync(origin);
  git(origin, "init", "--bare", "-b", "main");
  git(root, "clone", "-q", origin, work);
  writeFileSync(join(work, "a.txt"), "a");
  git(work, "add", ".");
  git(work, "commit", "-q", "-m", "A");
  git(work, "push", "-q", "origin", "HEAD:main");
  // someone else advances origin/main; `work` stays one commit behind (a stale local main)
  git(root, "clone", "-q", origin, other);
  writeFileSync(join(other, "b.txt"), "b");
  git(other, "add", ".");
  git(other, "commit", "-q", "-m", "B");
  git(other, "push", "-q", "origin", "HEAD:main");
  originTip = git(other, "rev-parse", "HEAD");
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("pnpm branch (scripts/new-branch.mjs)", () => {
  it("cuts the branch from the latest origin/main, not the stale local main", () => {
    expect(git(work, "rev-parse", "HEAD")).not.toBe(originTip);
    const r = spawnSync("node", [script, "feature-x"], { cwd: work, encoding: "utf8", env });
    expect(r.status).toBe(0);
    expect(git(work, "branch", "--show-current")).toBe("feature-x");
    expect(git(work, "rev-parse", "HEAD")).toBe(originTip);
  });

  it("does not track origin/main, so a plain push cannot target main", () => {
    expect(
      spawnSync("git", ["config", "branch.feature-x.remote"], { cwd: work, encoding: "utf8", env }).stdout.trim(),
    ).toBe("");
  });

  it("refuses to run without a branch name", () => {
    const r = spawnSync("node", [script], { cwd: work, encoding: "utf8", env });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/Usage: pnpm branch/);
  });
});
