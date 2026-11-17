import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Pushes from a throwaway clone to a throwaway bare remote, with only this repo's pre-push hook installed (ADR-016).
const HOOK = resolve(__dirname, "../../.githooks/pre-push");
// A git hook (pre-commit runs these tests) exports GIT_INDEX_FILE and friends; they must not reach the scratch repos.
const env = { ...process.env };
for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];

let dir: string;
const git = (...args: string[]) =>
  spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args], {
    cwd: join(dir, "work"),
    env,
    encoding: "utf8",
  });
const remoteBranches = () =>
  spawnSync("git", ["--git-dir", join(dir, "remote.git"), "branch", "--format=%(refname:short)"], {
    env,
    encoding: "utf8",
  })
    .stdout.split("\n")
    .filter(Boolean);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pre-push-"));
  spawnSync("git", ["init", "-q", "--bare", join(dir, "remote.git")], { env });
  mkdirSync(join(dir, "hooks"));
  copyFileSync(HOOK, join(dir, "hooks", "pre-push"));
  mkdirSync(join(dir, "work"));
  git("init", "-q", "-b", "feature");
  git("config", "core.hooksPath", join(dir, "hooks"));
  git("remote", "add", "origin", join(dir, "remote.git"));
  git("commit", "-q", "--allow-empty", "-m", "fixture");
}, 30_000); // git starts slowly on Windows
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe(".githooks/pre-push", { timeout: 30_000 }, () => {
  it("lets an ordinary branch through", () => {
    expect(git("push", "-q", "origin", "feature").status).toBe(0);
    expect(remoteBranches()).toEqual(["feature"]);
  });

  it("refuses a push to main whatever the local branch is called", () => {
    const pushed = git("push", "-q", "origin", "feature:main");
    expect(pushed.status).not.toBe(0);
    expect(pushed.stderr).toContain("Refusing to push to main");
    expect(remoteBranches()).toEqual([]);
  });

  it("refuses a push of several branches when one of them is main", () => {
    expect(git("push", "-q", "origin", "feature", "feature:main").status).not.toBe(0);
    expect(remoteBranches()).toEqual([]);
  });
});
