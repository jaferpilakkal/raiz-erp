// Design-system rule (docs/plans/ui-redesign.md §3 decision 11, §4.1-4.2): app/ and components/ (outside
// components/ui/) stay on the type, spacing and radius scale. Refused: an arbitrary font size, a font weight other than
// 400 and 600 (the two the brand prints and the equal-width figures have, ADR-044), a half-step spacing
// (px-2.5, gap-1.5), rounded-xl and larger, a shadow class, toLocaleString(, and a typed "—", "–" or "·" in JSX text.
// Every file is held to it (the list of files still to migrate was emptied and deleted at stage 13); the paper
// mirrors below keep the paper's own sizes, spacings and separators.
// Raw values (plan stage 2, RC2) are refused in every file, listed or not, outside components/ui/ and the paper
// mirrors (LetterView, CardView, TermStatementSheet, app/print/), which print what the paper prints: a grade name
// printed as stored, a bare formatAed( (use Money), toLocaleString(, "AY" typed before a year, an inline admission-type
// ternary; (stage 3) an old status token (status-office, -parent, -ok, -enrolled, -closed, -done) and a status
// fill written by hand (bg-status-<role>-soft): a status is drawn by Badge, a note by Alert.
// A line that must break a rule says `design-scale: allow` and why.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = ["app", "components"];
const skip = (p) =>
  /__tests__|\.test\.|node_modules/.test(p) || /(^|\/)components\/ui(\/|$)/.test(p.replaceAll("\\", "/"));

const V = "(?:[a-z-]+:)*"; // variants (md:, hover:)
const SPACING = "(?:p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|ms|me|gap|gap-x|gap-y|space-x|space-y)";
const classRules = [
  [new RegExp(String.raw`^${V}text-\[[^\]]*\d(?:px|rem|em|pt)\]$`), "arbitrary font size: use a type step"],
  [
    new RegExp(String.raw`^${V}font-(?:thin|extralight|light|medium|bold|extrabold|black)$`),
    "font weight: font-normal or font-semibold only",
  ],
  [new RegExp(String.raw`^${V}-?${SPACING}-\d+\.5$`), "half-step spacing: use the 4, 8, 12, 16, 24, 32, 48 scale"],
  [
    new RegExp(String.raw`^${V}rounded(?:-(?:t|b|l|r|s|e|tl|tr|bl|br|ss|se|es|ee))?-(?:xl|2xl|3xl|4xl)$`),
    "radius above 8 px",
  ],
  [
    new RegExp(String.raw`^${V}shadow(?:-(?!none$)[\w[\]_(),.-]+)?$`),
    "shadow class: only what floats, through the component",
  ],
];
const glyph = "[—–·]";
const valueRules = [
  [/toLocaleString\(/, "toLocaleString(: use the format layer"],
  [/\bformatAed\(|(?<![\w.])aed\(/, "bare formatAed(: use Money or formatMoney"],
  [/(?<![=$])\{\s*[\w.?!]*\.(?:gradeName|grade_name|grade)\s*\}/, "raw grade name: use formatGrade or formatClass"],
  [/\bAY \$\{|>\s*AY \{|["'`]AY ["'`]/, "AY typed inline: use formatYear"],
  [/===\s*["'](?:new|re_registration)["']\s*\?\s*["'`]/, "admission type written inline: use formatAdmissionType"],
  // stage 3: a status is drawn by Badge, a note by Alert (plan 4.5, 6)
  [
    /status-(?:office|parent|ok|enrolled|closed|done)\b/,
    "old status token: draw a status with Badge, a note with Alert",
  ],
  [/\bbg-status-(?:neutral|info|warning|success|danger)-soft\b/, "status fill written by hand: use Alert"],
];
const MIRRORS = /(^|\/)(components\/(LetterView|CardView|TermStatementSheet)\.tsx|app\/print\/)/;
const textRules = [
  [new RegExp(String.raw`(?<![=-])>[^<>{}]*${glyph}`), "typed dash or dot in JSX text"],
  [new RegExp(String.raw`\{\s*["'\`][^"'\`]*${glyph}[^"'\`]*["'\`]\s*\}`), "typed dash or dot in JSX text"],
  [new RegExp(String.raw`^\s*[^<>{}=;"\`/*]*${glyph}[^<>{}=;"\`]*$`), "typed dash or dot in JSX text"],
];

export function violations(text, { values = true, scale = true } = {}) {
  const out = [];
  text.split("\n").forEach((line, i) => {
    if (line.includes("design-scale: allow") || /^\s*(\/\/|\*|\/\*|\{\/\*|import |export .* from )/.test(line)) return;
    const found = new Set();
    if (scale) {
      for (const tok of line.split(/[\s"'`{}$]+/))
        for (const [re, why] of classRules) if (re.test(tok)) found.add(`${tok}: ${why}`);
      for (const [re, why] of textRules) if (re.test(line)) found.add(why);
    }
    if (values) for (const [re, why] of valueRules) if (re.test(line)) found.add(why);
    for (const f of found) out.push([i + 1, f]);
  });
  return out;
}

function files(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (skip(p)) continue;
    if (statSync(p).isDirectory()) files(p, acc);
    else if (/\.(tsx?|css)$/.test(name)) acc.push(p.replaceAll("\\", "/"));
  }
  return acc;
}

let bad = 0;
const all = roots.flatMap((r) => {
  try {
    return files(r);
  } catch (e) {
    if (e.code !== "ENOENT") throw e; // a root may not exist yet
    return [];
  }
});
for (const f of all) {
  const paper = MIRRORS.test(f);
  for (const [n, why] of violations(readFileSync(f, "utf8"), { values: !paper, scale: !paper })) {
    console.error(`${f}:${n}: ${why}`);
    bad++;
  }
}
if (bad) process.exit(1);
console.log(`design-scale: ok (${all.length} files)`);
