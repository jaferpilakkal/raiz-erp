// Per e2e spec: the count of tests and of `expect(` at two git refs, so a redesign can show it removed no assertion.
// Run from the repo root: node docs/ui-audit/tools/assertions.mjs <baseRef> <headRef>   (default: main HEAD)
import { execFileSync } from "node:child_process";

const [base = "main", head = "HEAD"] = process.argv.slice(2);
const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 64 << 20 });
const specs = (ref) => {
  const out = Object.create(null);
  for (const f of git("ls-tree", "-r", "--name-only", ref, "tests/e2e").split("\n").filter((f) => f.endsWith(".spec.ts"))) {
    const src = git("show", `${ref}:${f}`);
    out[f.replace("tests/e2e/", "")] = {
      tests: (src.match(/^\s*test(?:\.(?:only|fixme))?\(/gm) || []).length,
      expects: (src.match(/\bexpect(?:\.soft)?\(/g) || []).length,
    };
  }
  return out;
};
const a = specs(base);
const b = specs(head);
const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
const w = Math.max(...names.map((n) => n.length), 4);
const cell = (v, k) => String(v?.[k] ?? "-").padStart(7);
console.log(`${"spec".padEnd(w)}  ${"tests".padStart(7)}${"".padStart(8)}  ${"expect(".padStart(7)}`);
console.log(`${"".padEnd(w)}  ${base.slice(0, 7).padStart(7)}${head.slice(0, 7).padStart(8)}  ${base.slice(0, 7).padStart(7)}${head.slice(0, 7).padStart(8)}`);
let lost = 0;
const tot = { at: 0, bt: 0, ae: 0, be: 0 };
for (const n of names) {
  console.log(`${n.padEnd(w)}  ${cell(a[n], "tests")}${cell(b[n], "tests").padStart(8)}  ${cell(a[n], "expects")}${cell(b[n], "expects").padStart(8)}${(b[n]?.expects ?? 0) < (a[n]?.expects ?? 0) || (b[n]?.tests ?? 0) < (a[n]?.tests ?? 0) ? "  <- fewer" : ""}`);
  tot.at += a[n]?.tests ?? 0; tot.bt += b[n]?.tests ?? 0; tot.ae += a[n]?.expects ?? 0; tot.be += b[n]?.expects ?? 0;
  if ((b[n]?.expects ?? 0) < (a[n]?.expects ?? 0)) lost++;
}
console.log(`${"total".padEnd(w)}  ${String(tot.at).padStart(7)}${String(tot.bt).padStart(8)}  ${String(tot.ae).padStart(7)}${String(tot.be).padStart(8)}`);
if (lost) process.exitCode = 1; // a spec with fewer assertions than the base
