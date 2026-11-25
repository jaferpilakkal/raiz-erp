import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readLease, run, writeLease } from "../lease.mjs";

// Git hooks (pre-commit runs this test) export GIT_DIR and friends; keep them away from the temporary repositories.
const env = { ...process.env };
for (const k of Object.keys(env)) if (k.startsWith("GIT_")) delete env[k];
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();

let root: string;
let a: string; // one runner's clone
let b: string; // another runner's clone
const t0 = Date.parse("2026-11-25T10:00:00Z");

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "lease-"));
  const origin = join(root, "origin.git");
  mkdirSync(origin);
  git(origin, "init", "-q", "--bare");
  a = join(root, "a");
  b = join(root, "b");
  git(root, "clone", "-q", origin, a);
  git(root, "clone", "-q", origin, b);
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("the autopilot lease (scripts/lease.mjs)", () => {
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
