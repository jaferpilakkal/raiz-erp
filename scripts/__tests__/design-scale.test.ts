import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Runs the real check in a throwaway git repo: components/, a list file, and a `main` branch holding the list.
const script = resolve(__dirname, "../design-scale.mjs");
const LIST = "scripts/design-scale-pending.json";
// a git hook sets GIT_DIR and GIT_INDEX_FILE: they must not reach the throwaway repo
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))) as NodeJS.ProcessEnv;
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env, stdio: "ignore" });

let dir: string;
const put = (rel: string, text: string) => {
  mkdirSync(join(dir, rel, ".."), { recursive: true });
  writeFileSync(join(dir, rel), text);
};
const run = () => {
  const r = spawnSync(process.execPath, [script], { cwd: dir, env, encoding: "utf8" });
  return { ok: r.status === 0, out: r.stderr };
};
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "design-scale-"));
  put(LIST, "[]");
  git(dir, "init", "-q", "-b", "main");
  git(dir, "add", "-A");
  git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "list");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("design-scale", () => {
  it("passes on-scale classes, rounded-full, shadow-none, components/ui and the allow marker", () => {
    put("components/Fine.tsx", `<p className="gap-2 px-3 rounded-lg rounded-full shadow-none text-sm">AED 2,700</p>`);
    put("components/ui/Any.tsx", `<p className="px-2.5 shadow-sm rounded-2xl text-[10px] bg-status-info-soft" />`);
    put("components/Marked.tsx", `const x = "px-2.5"; // design-scale: allow (a paper mirror)`);
    expect(run()).toEqual({ ok: true, out: "" });
  });

  it.each([
    ["an arbitrary font size", `<p className="md:text-[1.625rem]" />`, "arbitrary font size"],
    ["a half-step spacing", `<p className="px-2.5" />`, "half-step spacing"],
    ["a negative half-step margin", `<p className="-mt-0.5" />`, "half-step spacing"],
    ["rounded-xl", `<p className="rounded-xl" />`, "radius above 8 px"],
    ["a shadow class", `<p className="hover:shadow-sm" />`, "shadow class"],
    ["toLocaleString", `const s = n.toLocaleString("en-US");`, "toLocaleString("],
    ["a typed dash in JSX text", `<p>Fee — due</p>`, "typed dash or dot in JSX text"],
    ["a typed dot between tags", `<p><b>A</b> · <b>B</b></p>`, "typed dash or dot in JSX text"],
    ["a typed dot in a string child", `<p>{" · "}</p>`, "typed dash or dot in JSX text"],
    ["a raw grade name", `<td>{x.gradeName}</td>`, "raw grade name"],
    ["a bare formatAed", `<td>{formatAed(r.total)}</td>`, "bare formatAed("],
    ["AY typed inline", "<p>{`AY ${year.label}`}</p>", "AY typed inline"],
    ["an inline admission type", `<td>{r.type === "new" ? "New" : "Re-reg"}</td>`, "admission type written inline"],
    ["an old status token", `<p className="bg-muted text-status-ok" />`, "old status token"],
    [
      "an old status token in a CSS variable",
      `box-shadow: 0 0 0 3px var(--color-status-office-soft);`,
      "old status token",
    ],
    [
      "a status fill written by hand",
      `<p className="rounded-lg bg-status-warning-soft px-4" />`,
      "status fill written by hand",
    ],
  ])("refuses %s, naming the file and line", (_, line, message) => {
    put("components/Planted.tsx", `// fine\n${line}`);
    const r = run();
    expect(r.ok).toBe(false);
    expect(r.out).toContain(`components/Planted.tsx:2:`);
    expect(r.out).toContain(message);
  });

  it("skips a listed file, but fails once the listed file is clean", () => {
    put("components/Old.tsx", `<p className="px-2.5" />`);
    put(LIST, `["components/Old.tsx"]`);
    git(dir, "add", "-A");
    git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "x");
    expect(run().ok).toBe(true); // on main with the list as committed: skipped
    put("components/Old.tsx", `<p className="px-2" />`);
    const r = run();
    expect(r.ok).toBe(false);
    expect(r.out).toContain("is clean now");
  });

  it("holds a listed file to the raw-value rules; the paper mirrors may print raw values", () => {
    put("components/Old.tsx", `<p className="px-2.5" />`);
    put(LIST, `["components/Old.tsx"]`);
    git(dir, "add", "-A");
    git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "x");
    put("components/TermStatementSheet.tsx", `<td>{formatAed(s.total)}</td>`);
    put("app/print/divisions/page.tsx", `<p>{list.grade}</p>`);
    expect(run()).toEqual({ ok: true, out: "" });
    put("components/Old.tsx", `<p className="px-2.5">{x.gradeName}</p>`);
    const r = run();
    expect(r.ok).toBe(false);
    expect(r.out).toContain("components/Old.tsx:1: raw grade name");
    expect(r.out).not.toContain("half-step");
  });

  it("fails when a file is added to the list (the list may only shrink)", () => {
    put("components/New.tsx", `<p className="px-2.5" />`);
    put(LIST, `["components/New.tsx"]`);
    const r = run();
    expect(r.ok).toBe(false);
    expect(r.out).toContain("the list may only shrink");
  });
});
