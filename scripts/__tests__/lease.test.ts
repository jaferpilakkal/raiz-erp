import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse, readLease, run, writeLease } from "../lease.mjs";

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
const min = 60_000;

describe("the autopilot lease (scripts/lease.mjs)", () => {
  let a: string; // one runner's clone
  let b: string; // another runner's clone
  let origin: string;
  beforeAll(() => ({ origin, a, b } = repos()));

  it("is taken when free, and refused to another holder while it is live", () => {
    expect(run(["read"], a, t0)).toEqual({ code: 0, out: "none" });
    expect(run(["take", "pc-1", "claude/m10", "--session=local_1"], a, t0)).toEqual({
      code: 0,
      out: "take: holder=pc-1 until=2026-11-25T11:30:00Z branch=claude/m10 session=local_1 at=2026-11-25T10:00:00Z",
    });
    // another run of the same runner is another holder
    expect(run(["take", "pc-2"], b, t0 + min).out).toMatch(/^held: holder=pc-1 .* session=local_1 /);
    expect(run(["take", "cloud-1"], b, t0 + min).code).toBe(1);
  });

  it("lives on the branch claude/autopilot-lease (cloud runs may push only claude/ branches), never deployed", () => {
    expect(git(origin, "for-each-ref", "--format=%(refname)")).toBe("refs/heads/claude/autopilot-lease");
    expect(git(origin, "ls-tree", "--name-only", "claude/autopilot-lease")).toBe("vercel.json");
    expect(JSON.parse(git(origin, "show", "claude/autopilot-lease:vercel.json"))).toEqual({
      git: { deploymentEnabled: false },
    });
  });

  it("is renewed and released only by its holder; branch and session carry over, the heartbeat moves", () => {
    expect(run(["renew", "cloud-1"], b, t0).out).toMatch(/^not yours/);
    expect(run(["renew", "pc-1"], a, t0 + 30 * min).out).toBe(
      "renew: holder=pc-1 until=2026-11-25T12:00:00Z branch=claude/m10 session=local_1 at=2026-11-25T10:30:00Z",
    );
    expect(run(["release", "cloud-1"], b, t0).code).toBe(1);
    expect(run(["release", "pc-1"], a, t0 + 40 * min).code).toBe(0);
    expect(run(["take", "cloud-1"], b, t0 + 41 * min).out).toBe(
      "take: holder=cloud-1 until=2026-11-25T12:11:00Z branch=claude/m10 session= at=2026-11-25T10:41:00Z",
    );
  });

  it("is taken after it expires, and an owner may hold it longer", () => {
    expect(run(["take", "owner-1", "claude/m11", "600"], a, t0 + 200 * min).out).toBe(
      "take: holder=owner-1 until=2026-11-25T23:20:00Z branch=claude/m11 session= at=2026-11-25T13:20:00Z",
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

  it("refuses an unknown command, a missing holder or a takeover without the dead holder", () => {
    expect(run(["take"], a, t0).code).toBe(2);
    expect(run(["steal", "pc-9"], a, t0).code).toBe(2);
    expect(run(["takeover", "pc-9"], a, t0).code).toBe(2);
  });
});

describe("a supervisor's takeover of a dead holder's live lease", () => {
  let a: string;
  let b: string;
  beforeAll(() => {
    ({ a, b } = repos());
    run(["take", "pc-dead", "claude/m14", "--session=local_dead"], a, t0);
  });

  it("is refused when it names another holder than the one on the lease", () => {
    expect(run(["takeover", "pc-new", "pc-other", "--session=local_new"], b, t0 + 10 * min).out).toMatch(
      /^not that holder: holder=pc-dead /,
    );
  });

  it("replaces exactly the named holder, keeping its work branch; the dead run's renew then fails", () => {
    expect(run(["takeover", "pc-new", "pc-dead", "--session=local_new"], b, t0 + 10 * min).out).toBe(
      "takeover: holder=pc-new until=2026-11-25T11:40:00Z branch=claude/m14 session=local_new at=2026-11-25T10:10:00Z",
    );
    // a second supervisor that judged the same holder dead finds it gone
    expect(run(["takeover", "pc-other", "pc-dead"], a, t0 + 11 * min).out).toMatch(/^not that holder: holder=pc-new /);
    // the dead run, should it wake, may not renew or push
    expect(run(["renew", "pc-dead"], a, t0 + 12 * min).out).toMatch(/^not yours: holder=pc-new /);
  });

  it("never takes an owner's lease", () => {
    run(["takeover", "owner-7", "pc-new", "claude/m14", "600"], a, t0 + 20 * min);
    expect(run(["takeover", "pc-x", "owner-7"], b, t0 + 21 * min).out).toMatch(/^never an owner's lease/);
    expect(readLease(b).lease?.holder).toBe("owner-7");
  });
});

describe("the lease line", () => {
  it("reads a line written before it named the session and the heartbeat", () => {
    expect(parse("holder=pc-1 until=2026-11-25T11:30:00Z branch=claude/m10")).toEqual({
      holder: "pc-1",
      until: "2026-11-25T11:30:00Z",
      branch: "claude/m10",
      session: "",
      at: "",
    });
  });
});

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
