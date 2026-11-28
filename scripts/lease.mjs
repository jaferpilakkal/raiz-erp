// The autopilot's lease (docs/workflow.md §11, ADR-033): one line in the commit message of the branch
// `claude/autopilot-lease` on origin. Every write pushes with --force-with-lease, which the server applies only while
// the branch still points at the commit this run read: two runs that read the same lease cannot both take it (an atomic
// compare-and-set). A branch, not a tag: cloud runs may push only `claude/` branches (28 Nov 2026).
// Usage: pnpm -s lease read | take <holder> [branch] [minutes] | renew <holder> [branch] | release <holder>
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const REF = "refs/heads/claude/autopilot-lease";
// shortcut: runs started before 28 Nov 2026 still write the old tag; delete LEGACY once it has expired for good.
const LEGACY = "refs/tags/autopilot-lease";
const MINUTES = 90;
// The commit's only file, so Vercel never builds a preview of the lease branch.
const VERCEL = JSON.stringify({ git: { deploymentEnabled: false } });
const who = { NAME: "RAIZ autopilot", EMAIL: "autopilot@raiz.invalid" };
// GIT_DIR and friends (set inside git hooks) would point git at another repository than `cwd`.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
for (const role of ["AUTHOR", "COMMITTER"]) for (const [k, v] of Object.entries(who)) env[`GIT_${role}_${k}`] = v;

const git = (cwd, args, input = "") =>
  execFileSync("git", args, { cwd, env, input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const stamp = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

export const format = (l) => `holder=${l.holder} until=${l.until} branch=${l.branch}`;
export function parse(text) {
  const m = /holder=(\S+) until=(\S+) branch=(\S*)/.exec(text ?? "");
  return m ? { holder: m[1], until: m[2], branch: m[3] } : null;
}
export const live = (lease, now = Date.now()) => !!lease && Date.parse(lease.until) > now;

/**
 * The lease on origin and the commit of its branch ("" while there is none). While the branch holds no live lease, a
 * live one on the old tag counts instead, so a run that still writes the tag keeps it until it expires.
 */
export function readLease(cwd, now = Date.now()) {
  const refs = Object.fromEntries(
    git(cwd, ["ls-remote", "origin", REF, LEGACY])
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split(/\s+/).reverse()),
  );
  const at = (ref) => {
    if (!refs[ref]) return null;
    git(cwd, ["fetch", "-q", "--no-tags", "origin", ref]);
    return parse(git(cwd, ["log", "-1", "--format=%B", refs[ref]]));
  };
  const lease = at(REF);
  const old = live(lease, now) ? null : at(LEGACY);
  return { sha: refs[REF] ?? "", lease: live(old, now) ? old : lease };
}

/** Writes `lease` only if the branch still points at `expect`; false when another run wrote first. */
export function writeLease(cwd, expect, lease) {
  const blob = git(cwd, ["hash-object", "-w", "--stdin"], VERCEL);
  const tree = git(cwd, ["mktree"], `100644 blob ${blob}\tvercel.json\n`);
  const commit = git(cwd, ["commit-tree", tree, "-m", format(lease)]);
  try {
    git(cwd, ["push", "-q", `--force-with-lease=${REF}:${expect}`, "origin", `${commit}:${REF}`]);
    return true;
  } catch (e) {
    const why = String(e.stderr || e.message).trim();
    if (/stale info|fetch first|non-fast-forward/.test(why)) return false;
    // anything else (a refused ref, no access, no network) must say so, never pass for a lost race
    throw new Error(
      why
        .split("\n")
        .filter((l) => l.trim() && !l.startsWith("To "))
        .join(" / "),
    );
  }
}

export function run(argv, cwd = process.cwd(), now = Date.now()) {
  const [cmd, holder, branch, minutes] = argv;
  const { sha, lease } = readLease(cwd, now);
  if (cmd === "read") return { code: 0, out: lease ? format(lease) : "none" };
  if (!holder || !["take", "renew", "release"].includes(cmd))
    return {
      code: 2,
      out: "Usage: pnpm -s lease read | take <holder> [branch] [minutes] | renew <holder> [branch] | release <holder>",
    };
  const mine = lease?.holder === holder;
  if (cmd === "take" && live(lease, now) && !mine) return { code: 1, out: `held: ${format(lease)}` };
  if (cmd !== "take" && !mine) return { code: 1, out: `not yours: ${lease ? format(lease) : "none"}` };
  const span = cmd === "release" ? 0 : Number(minutes ?? MINUTES) * 60_000;
  const next = { holder, until: stamp(now + span), branch: branch ?? lease?.branch ?? "" };
  try {
    return writeLease(cwd, sha, next)
      ? { code: 0, out: `${cmd}: ${format(next)}` }
      : { code: 1, out: "lost: another run wrote the lease first" };
  } catch (e) {
    return { code: 1, out: `push refused: ${e.message}` };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { code, out } = run(process.argv.slice(2));
  console.log(out);
  process.exit(code);
}
