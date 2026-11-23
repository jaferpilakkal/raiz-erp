// Design-system rule (docs/design-system.md → Colour): app/ and components/ colour only with the theme's tokens, the
// `--color-*` names in app/globals.css. Refused: a raw hex value, an arbitrary colour (`bg-[#…]`, `[rgb(…)]`), a
// Tailwind palette class the theme does not define (`text-red-500`, `neutral-950`), and text lighter than
// neutral-500 (under 4.5:1 on white). A line that must break the rule says `design-colours: allow` and why.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = ["app", "components"];
const THEME = join("app", "globals.css"); // where the tokens are defined, so its own values are not checked
const PALETTE =
  "slate|gray|zinc|neutral|stone|taupe|mauve|mist|olive|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const paletteClass = new RegExp(`(?<=-)((?:${PALETTE})-(?:50|[1-9]00|950))(?![\\w-])`, "g");
const hex = /(?<![&\w])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi;
const arbitrary = /-\[(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color-mix|color)\(/g;
const faintText = /(?<![\w-])text-neutral-(?:50|[1-4]00)(?![\w-])/g;
const skip = (p) => /__tests__|\.test\.|node_modules/.test(p);

const tokens = new Set([...readFileSync(THEME, "utf8").matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1]));
let bad = 0;
const report = (p, i, what) => {
  console.error(`${p}:${i + 1}: ${what}`);
  bad++;
};

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (skip(p)) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|css)$/.test(name) && p !== THEME) {
      readFileSync(p, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (line.includes("design-colours: allow")) return;
          for (const m of line.matchAll(hex)) report(p, i, `raw colour ${m[0]}: use a theme token`);
          for (const m of line.matchAll(arbitrary)) report(p, i, `arbitrary colour ${m[0]}…]: use a theme token`);
          for (const m of line.matchAll(paletteClass))
            if (!tokens.has(m[1])) report(p, i, `${m[1]} is not a theme colour: use a token from ${THEME}`);
          for (const m of line.matchAll(faintText))
            report(p, i, `${m[0]} is too faint for text (under 4.5:1 on white): use text-muted-foreground`);
        });
    }
  }
}
for (const r of roots) {
  try {
    walk(r);
  } catch (e) {
    if (e.code !== "ENOENT") throw e; // a root may not exist yet
  }
}
if (bad) process.exit(1);
console.log("design-colours: ok");
