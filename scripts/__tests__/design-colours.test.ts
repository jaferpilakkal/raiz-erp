import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Runs the real check in a throwaway tree: a theme like app/globals.css and one planted component.
const script = resolve(__dirname, "../design-colours.mjs");
const THEME = `@theme inline {
  --color-primary: var(--primary);
  --color-muted-foreground: var(--muted-foreground);
  --color-status-ok-soft: #e2f3ea;
  --color-neutral-300: oklch(0.87 0.014 300);
  --color-neutral-400: oklch(0.708 0.018 300);
  --color-neutral-500: oklch(0.5 0.02 300);
}
:root { --primary: #6e4099; }
`;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "design-colours-"));
  mkdirSync(join(dir, "app"));
  mkdirSync(join(dir, "components", "__tests__"), { recursive: true });
  writeFileSync(join(dir, "app", "globals.css"), THEME);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const check = (tsx: string) => {
  writeFileSync(join(dir, "components", "Planted.tsx"), tsx);
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: "utf8" });
  return { ok: r.status === 0, out: r.stderr };
};

describe("design-colours", () => {
  it("passes theme tokens, opacity, white, the redefined neutrals and non-colour uses of #", () => {
    const r = check(
      [
        `<p className="bg-status-ok-soft text-primary/80 text-white border-neutral-300 text-neutral-500" />`,
        `<a href="#add-fee">&#160;</a>`,
        `<p className="text-muted-foreground" />`,
      ].join("\n"),
    );
    expect(r).toEqual({ ok: true, out: "" });
  });

  it.each([
    ["a palette class the theme lacks", `<p className="text-red-500" />`, "red-500 is not a theme colour"],
    ["a neutral the theme does not redefine", `<p className="bg-neutral-950" />`, "neutral-950 is not a theme colour"],
    ["a raw hex value", `const c = "#2e1a47";`, "raw colour #2e1a47"],
    ["an arbitrary hex class", `<p className="bg-[#fff]" />`, "raw colour #fff"],
    ["an arbitrary colour function", `<p className="text-[rgb(0_0_0)]" />`, "arbitrary colour -[rgb("],
    ["faint neutral text", `<p className="hover:text-neutral-400" />`, "text-neutral-400 is too faint for text"],
  ])("refuses %s, naming the file and line", (_, line, message) => {
    const r = check(`// fine\n${line}`);
    expect(r.ok).toBe(false);
    expect(r.out).toContain(`Planted.tsx:2: ${message}`);
  });

  it("lets a line marked with its reason through, and skips the theme file and tests", () => {
    writeFileSync(join(dir, "components", "__tests__", "x.test.tsx"), `<p className="text-red-500" />`);
    const r = check(`const c = "#2e1a47"; // design-colours: allow (a meta tag needs a literal)`);
    expect(r).toEqual({ ok: true, out: "" });
  });
});
