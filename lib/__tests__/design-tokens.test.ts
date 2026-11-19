import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The UI audit found every screen in Times New Roman: `--font-sans: var(--font-sans)` referred to itself, so the
// browser dropped it with no error (docs/ui-audit.md, root cause 1). These keep the wiring honest.
const css = readFileSync(resolve(__dirname, "../../app/globals.css"), "utf8");
const layout = readFileSync(resolve(__dirname, "../../app/layout.tsx"), "utf8");

describe("design tokens", () => {
  it("the sans font is the variable next/font sets for Poppins, never itself", () => {
    const sans = css.match(/--font-sans:\s*([^;]+);/)?.[1] ?? "";
    expect(sans).toMatch(/^var\(--font-poppins\)/);
    expect(sans).not.toContain("var(--font-sans)");
    expect(layout).toMatch(/Poppins\(\{[^}]*variable:\s*"--font-poppins"/);
  });

  it("inputs keep a 3:1 edge and the brand purple", () => {
    expect(css).toMatch(/--input:\s*#8f86a0/);
    expect(css).toMatch(/--primary:\s*#6e4099/);
  });
});
