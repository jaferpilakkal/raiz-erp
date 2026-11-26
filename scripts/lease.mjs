// The autopilot's lease (docs/workflow.md §11, ADR-033): one line in the commit message of the tag `autopilot-lease` on
// origin. Every write pushes with --force-with-lease, which the server applies only while the tag still points at the
// commit this run read: two runs that read the same lease cannot both take it (an atomic compare-and-set).
// Usage: pnpm -s lease read | take <holder> [branch] [minutes] | renew <holder> [branch] | release <holder>
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const TAG = "refs/tags/autopilot-lease";
const MINUTES = 90;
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

/** The lease on origin and the commit it sits on ("" while there is none). */
export function readLease(cwd) {
  const sha = git(cwd, ["ls-remote", "origin", TAG]).split(/\s/)[0];
  if (!sha) return { sha: "", lease: null };
  git(cwd, ["fetch", "-q", "--no-tags", "origin", TAG]);
  return { sha, lease: parse(git(cwd, ["log", "-1", "--format=%B", sha])) };
}

/** Writes `lease` only if the tag still points at `expect`; false when another run wrote first. */
export function writeLease(cwd, expect, lease) {
  const commit = git(cwd, ["commit-tree", git(cwd, ["mktree"]), "-m", format(lease)]);
  try {
    git(cwd, ["push", "-q", `--force-with-lease=${TAG}:${expect}`, "origin", `${commit}:${TAG}`]);
    return true;
  } catch {
    return false;
  }
}

export function run(argv, cwd = process.cwd(), now = Date.now()) {
  const [cmd, holder, branch, minutes] = argv;
  const { sha, lease } = readLease(cwd);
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
  return writeLease(cwd, sha, next)
    ? { code: 0, out: `${cmd}: ${format(next)}` }
    : { code: 1, out: "lost: another run wrote the lease first" };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { code, out } = run(process.argv.slice(2));
  console.log(out);
  process.exit(code);
}
