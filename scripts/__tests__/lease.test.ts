import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readLease, run, writeLease } from "../lease.mjs";

// Git hooks (pre-commit runs this test) export GIT_DIR and friends; keep them away from the temporary repositories.
const env = { ...process.env };
for (const k of Object.keys(env)) if (k.startsWith("GIT_")) delete env[k];
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();

const roots: string[] = [];
/** A bare origin and two runners' clones of it. */
function repos() {
  const root = mkdtempSync(join(tmpdir(), "lease-"));
  roots.push(root);
  const origin = join(root, "origin.git");
  mkdirSync(origin);
  git(origin, "init", "-q", "--bare");
  const [a, b] = ["a", "b"].map((n) => join(root, n));
  git(root, "clone", "-q", origin, a);
  git(root, "clone", "-q", origin, b);
  return { origin, a, b };
}
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

const t0 = Date.parse("2026-11-25T10:00:00Z");

describe("the autopilot lease (scripts/lease.mjs)", () => {
  let a: string; // one runner's clone
  let b: string; // another runner's clone
  let origin: string;
  beforeAll(() => ({ origin, a, b } = repos()));

  it("is taken when free, and refused to another holder while it is live", () => {
    expect(run(["read"], a, t0)).toEqual({ code: 0, out: "none" });
    expect(run(["take", "pc-1", "claude/m10"], a, t0)).toEqual({
      code: 0,
      out: "take: holder=pc-1 until=2026-11-25T11:30:00Z branch=claude/m10",
    });
    // another run of the same runner is another holder
    expect(run(["take", "pc-2"], b, t0 + 60_000).out).toMatch(/^held: holder=pc-1 /);
    expect(run(["take", "cloud-1"], b, t0 + 60_000).code).toBe(1);
  });

  it("lives on the branch claude/autopilot-lease (cloud runs may push only claude/ branches), never deployed", () => {
    expect(git(origin, "for-each-ref", "--format=%(refname)")).toBe("refs/heads/claude/autopilot-lease");
    expect(git(origin, "ls-tree", "--name-only", "claude/autopilot-lease")).toBe("vercel.json");
    expect(JSON.parse(git(origin, "show", "claude/autopilot-lease:vercel.json"))).toEqual({
      git: { deploymentEnabled: false },
    });
  });

  it("is renewed and released only by its holder; the branch carries over unless given", () => {
    expect(run(["renew", "cloud-1"], b, t0).out).toMatch(/^not yours/);
    expect(run(["renew", "pc-1"], a, t0 + 30 * 60_000).out).toBe(
      "renew: holder=pc-1 until=2026-11-25T12:00:00Z branch=claude/m10",
    );
    expect(run(["release", "cloud-1"], b, t0).code).toBe(1);
    expect(run(["release", "pc-1"], a, t0 + 40 * 60_000).code).toBe(0);
    expect(run(["take", "cloud-1"], b, t0 + 41 * 60_000).out).toBe(
      "take: holder=cloud-1 until=2026-11-25T12:11:00Z branch=claude/m10",
    );
  });

  it("is taken after it expires, and an owner may hold it longer", () => {
    expect(run(["take", "owner-1", "claude/m11", "600"], a, t0 + 200 * 60_000).out).toBe(
      "take: holder=owner-1 until=2026-11-25T23:20:00Z branch=claude/m11",
    );
  });

  it("lets only one of two runs that read the same lease write it (compare-and-set on origin)", () => {
    const seenByA = readLease(a);
    const seenByB = readLease(b);
    expect(seenByA.sha).toBe(seenByB.sha);
    const lease = { until: "2026-11-26T00:00:00Z", branch: "claude/m11" };
    expect(writeLease(a, seenByA.sha, { holder: "pc-3", ...lease })).toBe(true);
    expect(writeLease(b, seenByB.sha, { holder: "cloud-3", ...lease })).toBe(false);
    expect(readLease(b).lease?.holder).toBe("pc-3");
  });

  it("refuses an unknown command or a missing holder", () => {
    expect(run(["take"], a, t0).code).toBe(2);
    expect(run(["steal", "pc-9"], a, t0).code).toBe(2);
  });
});

describe("the old lease on the tag autopilot-lease (runs started before the move)", () => {
  let a: string;
  let b: string;
  beforeAll(() => {
    ({ a, b } = repos());
    oldWrite(a, "holder=pc-old until=2026-11-25T11:00:00Z branch=claude/m13");
  });

  it("holds while it is live", () => {
    expect(run(["read"], b, t0).out).toBe("holder=pc-old until=2026-11-25T11:00:00Z branch=claude/m13");
    expect(run(["take", "cloud-1"], b, t0).out).toMatch(/^held: holder=pc-old /);
  });

  it("is retired by the first new write, so an old copy that wakes later can neither renew nor take it", () => {
    const before = tagSha(a);
    expect(run(["take", "cloud-2"], b, t0 + 120 * 60_000).code).toBe(0);
    // an old copy reads the tag: a live lease of another holder, so its take says held and its renew not yours
    expect(git(a, "log", "-1", "--format=%B", tagSha(a))).toBe("holder=retired until=9999-12-31T00:00:00Z branch=");
    // and a write it had prepared from its earlier read is refused by the compare-and-set
    expect(() => oldWrite(a, "holder=pc-old until=2026-11-25T13:00:00Z branch=claude/m13", before)).toThrow();
    // the retired tag counts for nothing to the new script
    expect(run(["read"], a, t0 + 121 * 60_000).out).toBe("holder=cloud-2 until=2026-11-25T13:30:00Z branch=claude/m13");
  });

  it("cannot be taken over by a run that may not push the tag (the cloud): it says so and writes nothing", () => {
    const { origin, a: pc } = repos();
    oldWrite(pc, "holder=pc-old until=2026-11-25T11:00:00Z branch=claude/m13");
    const hook = join(origin, "hooks", "pre-receive");
    writeFileSync(hook, "#!/bin/sh\ngrep -q refs/tags/ && { echo 'tags are not allowed' >&2; exit 1; }\nexit 0\n");
    chmodSync(hook, 0o755);
    const { code, out } = run(["take", "cloud-3"], pc, t0 + 120 * 60_000);
    expect(code).toBe(1);
    expect(out).toContain("tags are not allowed");
    expect(git(origin, "for-each-ref", "--format=%(refname)", "refs/heads")).toBe("");
  });
});

/** What an old copy of the script writes: an empty commit on the tag, compare-and-set against `expect` when given. */
function oldWrite(cwd: string, lease: string, expect?: string) {
  const id = ["-c", "user.name=old", "-c", "user.email=old@raiz.invalid"]; // CI has no git identity
  const commit = git(cwd, ...id, "commit-tree", git(cwd, "mktree"), "-m", lease);
  const cas = expect ? [`--force-with-lease=refs/tags/autopilot-lease:${expect}`] : [];
  git(cwd, "push", "-q", ...cas, "origin", `${commit}:refs/tags/autopilot-lease`);
}
function tagSha(cwd: string) {
  const sha = git(cwd, "ls-remote", "origin", "refs/tags/autopilot-lease").split(/\s/)[0];
  git(cwd, "fetch", "-q", "--no-tags", "origin", "refs/tags/autopilot-lease");
  return sha;
}

describe("a push the server refuses for another reason than a lost race", () => {
  it("is reported with git's own words, not as lost", () => {
    const { origin, a } = repos();
    const hook = join(origin, "hooks", "pre-receive");
    writeFileSync(hook, "#!/bin/sh\necho 'pushes to this ref are not allowed' >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    const { code, out } = run(["take", "cloud-1"], a, t0);
    expect(code).toBe(1);
    expect(out).toMatch(/^push refused: /);
    expect(out).toContain("pushes to this ref are not allowed");
  });
});
