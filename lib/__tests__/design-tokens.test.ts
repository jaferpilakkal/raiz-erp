import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND } from "../documents/pdf/brand";

// The UI audit found every screen in Times New Roman: `--font-sans: var(--font-sans)` referred to itself, so the
// browser dropped it with no error (docs/ui-audit.md, root cause 1). These keep the wiring honest, and hold every
// colour pair of docs/plans/ui-redesign.md 4.4 above its WCAG floor.
const css = readFileSync(resolve(__dirname, "../../app/globals.css"), "utf8");
const layout = readFileSync(resolve(__dirname, "../../app/layout.tsx"), "utf8");

/** The declarations of the rule whose selector is exactly `selector` (at the start of a line). */
function block(selector: string): Record<string, string> {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, `${selector} block`).toBeGreaterThan(-1);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("\n}", at));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const comfortable = block(':root,\n[data-density="comfortable"]');
const root = { ...block(":root"), ...comfortable };
const dense = block('[data-density="dense"]');

/** Follow `var(--x)` through the declarations to the name it ends at; a name that refers to itself fails. */
function resolveVar(value: string, scope: Record<string, string>, seen: string[] = []): string {
  const ref = value.match(/^var\((--[\w-]+)/)?.[1];
  if (!ref) return value;
  expect(seen, `${ref} refers to itself`).not.toContain(ref);
  return scope[ref] === undefined ? ref : resolveVar(scope[ref], scope, [...seen, ref]);
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const c = (name: string) => {
  expect(root[name], name).toMatch(/^#[0-9a-f]{6}$/);
  return root[name];
};

describe("design tokens", () => {
  it("the UI font is Poppins; under dense its equal-width figures stand before it; no variable refers to itself", () => {
    expect(resolveVar(root["--font-ui"], root)).toBe("--font-poppins");
    expect(dense["--font-ui"]).toBe("var(--font-figures), var(--font-poppins)");
    expect(css).toMatch(/--font-sans:\s*var\(--font-ui\)/);
    for (const [name, value] of Object.entries({ ...root, ...dense })) expect(value).not.toContain(`var(${name})`);
    expect(layout).toMatch(/Poppins\(\{[^}]*variable:\s*"--font-poppins"/);
    // digits only: without the range, the figures' face would be asked for letters it does not have
    expect(layout).toMatch(/localFont\(\{[\s\S]*variable:\s*"--font-figures"[\s\S]*"unicode-range", value: "U\+30-39"/);
    expect(layout).toContain("${figures.variable}");
  });

  it("the brand's four colours are the brand book's, on screen and on paper (ADR-044)", () => {
    const book = { purple: "#743c9d", deep: "#361f53", green: "#00ab7b", yellow: "#ffd43f" };
    for (const [name, hex] of Object.entries(book)) {
      expect(css).toContain(`--color-brand-${name}: ${hex};`);
      expect(BRAND[name as keyof typeof book], `${name} on paper`).toBe(hex);
    }
    expect(contrast(book.deep, book.yellow), "a section label on yellow").toBeGreaterThanOrEqual(4.5);
  });

  it("the document previews inside the staff portal keep the printed face and sizes (comfortable, not dense)", () => {
    expect(resolveVar(comfortable["--font-ui"], root)).toBe("--font-poppins");
    expect(comfortable["--step-xs"]).toBe("0.8125rem");
    for (const file of ["LetterView", "CardView", "TermStatementSheet"])
      expect(readFileSync(resolve(__dirname, `../../components/${file}.tsx`), "utf8"), file).toContain(
        'data-density="comfortable"',
      );
    // unlayered, [data-density]'s font-size would beat the preview's own text-xs on the same element
    expect(css).toMatch(/@layer base \{\s*(\/\*[^*]*\*\/\s*)?\[data-density\] \{/);
  });

  it("text roles are 4.5:1 or better on white, and on the sunken tint where used", () => {
    for (const name of ["--foreground", "--muted-foreground", "--subtle-foreground", "--primary", "--destructive"])
      expect(contrast(c(name), c("--background")), name).toBeGreaterThanOrEqual(4.5);
    for (const name of ["--foreground", "--muted-foreground", "--subtle-foreground"])
      expect(contrast(c(name), c("--muted")), `${name} on sunken`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c("--primary-foreground"), c("--primary"))).toBeGreaterThanOrEqual(4.5);
  });

  it("control edges are 3:1 on white; the primary is the brand purple", () => {
    expect(contrast(c("--input"), c("--card"))).toBeGreaterThanOrEqual(3);
    expect(contrast(c("--ring"), c("--background"))).toBeGreaterThanOrEqual(3);
    expect(root["--primary"]).toBe("#743c9d");
  });

  it("the sidebar: links 4.5:1 on it; the current link white on the primary, its yellow icon 3:1 on that", () => {
    expect(contrast(c("--sidebar-foreground"), c("--sidebar"))).toBeGreaterThanOrEqual(4.5);
    // the fill is close to the sidebar's own purple: the yellow icon and the weight are what mark the current link
    expect(contrast("#ffffff", c("--primary"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c("--sidebar-primary"), c("--primary"))).toBeGreaterThanOrEqual(3);
  });

  it("each of the five status roles: dot 3:1 on white, text 4.5:1 on its soft fill and on white", () => {
    for (const role of ["neutral", "info", "warning", "success", "danger"]) {
      expect(contrast(c(`--status-${role}-dot`), "#ffffff"), `${role} dot`).toBeGreaterThanOrEqual(3);
      expect(contrast(c(`--status-${role}-text`), c(`--status-${role}-soft`)), `${role} text`).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(c(`--status-${role}-text`), "#ffffff"), `${role} text on white`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("radius is 4 / 6 / 8 and there are the two shadows that float", () => {
    expect(css).toMatch(/--radius-sm:\s*0\.25rem/);
    expect(css).toMatch(/--radius-md:\s*0\.375rem/);
    expect(css).toMatch(/--radius-lg:\s*0\.5rem/);
    expect(root["--shadow-menu"]).toBeTruthy();
    expect(root["--shadow-dialog"]).toBeTruthy();
  });

  it("each density sets all six type steps", () => {
    for (const scope of [root, dense])
      for (const k of ["xs", "sm", "base", "lg", "xl", "2xl"]) {
        expect(scope[`--step-${k}`], k).toBeTruthy();
        expect(scope[`--step-${k}-lh`], `${k} line`).toBeTruthy();
      }
    expect(dense["--step-sm"]).toBe("0.8125rem");
  });

  it("controls: 16 px and 44 px under comfortable; 13 px and 36 px under dense, 16 px below 640 px", () => {
    const comfortable = css.match(/\[data-density="comfortable"\] textarea \{([^}]*)\}/)?.[1] ?? "";
    expect(comfortable).toMatch(/min-height:\s*2\.75rem/);
    expect(comfortable).toMatch(/font-size:\s*1rem/);
    const dn = css.match(/\n {2}\[data-density="dense"\] textarea \{([^}]*)\}/)?.[1] ?? "";
    expect(dn).toMatch(/min-height:\s*2\.25rem/);
    expect(dn).toMatch(/font-size:\s*0\.8125rem/);
    // inputClass's py-2 (16 px) and two 1 px borders: a 16 px line keeps a one-line control at 36 px, not 38
    const line = css.match(/\n {2}\[data-density="dense"\] select \{([^}]*)\}/)?.[1] ?? "";
    expect(line).toMatch(/line-height:\s*1rem/);
    expect(css).toMatch(/@media \(width < 40rem\)\s*\{\s*\[data-density="dense"\][^{]*\{[^}]*font-size:\s*1rem/);
  });

  it("placeholders use the tertiary ink at full opacity", () => {
    const rule = css.match(/\n {2}::placeholder \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/color:\s*var\(--subtle-foreground\)/);
    expect(rule).toMatch(/opacity:\s*1;/);
  });

  it("tables: no row hover, no filled header, 8 px cells", () => {
    expect(css).not.toMatch(/tbody tr:hover/);
    expect(css.match(/\n {2}th \{([^}]*)\}/)?.[1]).not.toMatch(/background/);
    expect(css.match(/\n {2}td \{([^}]*)\}/)?.[1]).toMatch(/padding:\s*0\.5rem/);
  });
});
