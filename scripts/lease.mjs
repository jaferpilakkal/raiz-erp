// The autopilot's lease (docs/workflow.md §11, ADR-033): one line in the commit message of the branch
// `claude/autopilot-lease` on origin. Every write pushes with --force-with-lease, which the server applies only while
// the branch still points at the commit this run read: two runs that read the same lease cannot both take it (an atomic
// compare-and-set). A branch, not a tag: cloud runs may push only `claude/` branches (28 Nov 2026; the old tag
// `autopilot-lease` stays on origin, retired with a lease that never expires, so no old copy of this script can use it).
// The line names the holder's app session and the time of its last write, so a supervisor can tell whether the
// holder is still alive (§11 "Supervisor").
// Usage: pnpm -s lease read | take <holder> [branch] [minutes] | renew <holder> [branch] | release <holder>
//        | takeover <holder> <dead holder> [branch] [minutes]; take, renew and takeover accept --session=<session id>
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const REF = "refs/heads/claude/autopilot-lease";
const MINUTES = 90;
// The commit's only file, so Vercel never builds a preview of the lease branch.
const VERCEL = JSON.stringify({ git: { deploymentEnabled: false } });
const USAGE =
  "Usage: pnpm -s lease read | take <holder> [branch] [minutes] | renew <holder> [branch] | release <holder> | takeover <holder> <dead holder> [branch] [minutes]; --session=<id>";
const who = { NAME: "RAIZ autopilot", EMAIL: "autopilot@raiz.invalid" };
// GIT_DIR and friends (set inside git hooks) would point git at another repository than `cwd`.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
for (const role of ["AUTHOR", "COMMITTER"]) for (const [k, v] of Object.entries(who)) env[`GIT_${role}_${k}`] = v;

const git = (cwd, args, input = "") =>
  execFileSync("git", args, { cwd, env, input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const stamp = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

export const format = (l) =>
  `holder=${l.holder} until=${l.until} branch=${l.branch} session=${l.session ?? ""} at=${l.at ?? ""}`;
export function parse(text) {
  const m = /holder=(\S+) until=(\S+) branch=(\S*)(?: session=(\S*))?(?: at=(\S*))?/.exec(text ?? "");
  return m ? { holder: m[1], until: m[2], branch: m[3], session: m[4] ?? "", at: m[5] ?? "" } : null;
}
export const live = (lease, now = Date.now()) => !!lease && Date.parse(lease.until) > now;

/** The lease on origin and the commit it sits on ("" while there is none). */
export function readLease(cwd) {
  const sha = git(cwd, ["ls-remote", "origin", REF]).split(/\s/)[0];
  if (!sha) return { sha: "", lease: null };
  git(cwd, ["fetch", "-q", "--no-tags", "origin", REF]);
  return { sha, lease: parse(git(cwd, ["log", "-1", "--format=%B", sha])) };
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
  const flag = argv.find((a) => a.startsWith("--session="));
  const args = argv.filter((a) => a !== flag);
  const cmd = args[0];
  // takeover names the dead holder before the optional branch and minutes
  const [holder, dead, branch, minutes] = cmd === "takeover" ? args.slice(1) : [args[1], null, args[2], args[3]];
  const { sha, lease } = readLease(cwd);
  if (cmd === "read") return { code: 0, out: lease ? format(lease) : "none" };
  if (!holder || !["take", "renew", "release", "takeover"].includes(cmd) || (cmd === "takeover" && !dead))
    return { code: 2, out: USAGE };
  const mine = lease?.holder === holder;
  if (cmd === "take" && live(lease, now) && !mine) return { code: 1, out: `held: ${format(lease)}` };
  if (cmd === "takeover") {
    if (lease?.holder !== dead) return { code: 1, out: `not that holder: ${lease ? format(lease) : "none"}` };
    if (dead.startsWith("owner-")) return { code: 1, out: `never an owner's lease: ${format(lease)}` };
  } else if (cmd !== "take" && !mine) return { code: 1, out: `not yours: ${lease ? format(lease) : "none"}` };
  const span = cmd === "release" ? 0 : Number(minutes ?? MINUTES) * 60_000;
  const session = flag ? flag.slice("--session=".length) : mine ? lease.session : "";
  const next = { holder, until: stamp(now + span), branch: branch ?? lease?.branch ?? "", session, at: stamp(now) };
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
