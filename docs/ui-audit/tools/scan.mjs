// UI audit: static counts over app/ and components/ (type sizes, radii, glyph separators, formatter bypasses).
// Run from the repo root: node docs/ui-audit/tools/scan.mjs > scan.json   (--summary: the static numbers of
// docs/plans/ui-redesign.md §11 as one table)
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const files = execSync("git ls-files app components", { encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.(tsx|ts|css)$/.test(f) && !/\.test\./.test(f) && existsSync(f));

const count = Object.create(null);
const sites = Object.create(null);
const bump = (group, key, file, line) => {
  const c = (count[group] ??= Object.create(null));
  c[key] = (c[key] ?? 0) + 1;
  if (!file) return;
  const s = (sites[group] ??= Object.create(null));
  (s[key] ??= []).push(`${file}:${line}`);
};

const CLASS_GROUPS = {
  fontSize: /^(?:[a-z-]+:)*text-(xs|sm|base|lg|xl|2xl|3xl|4xl|\[[^\]]+(?:px|rem)\])$/,
  fontWeight: /^(?:[a-z-]+:)*font-(normal|medium|semibold|bold)$/,
  leading: /^(?:[a-z-]+:)*leading-[\w.[\]-]+$/,
  tracking: /^(?:[a-z-]+:)*tracking-[\w.[\]-]+$/,
  radius: /^(?:[a-z-]+:)*rounded(?:-[a-z]{1,2})?(?:-(?:none|xs|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\]))?$/,
  padding: /^(?:[a-z-]+:)*!?p[xytblr]?-[\d.]+!?$/,
  gap: /^(?:[a-z-]+:)*gap(?:-[xy])?-[\d.]+$/,
  margin: /^(?:[a-z-]+:)*-?m[xytblr]?-[\d.]+$/,
  minH: /^(?:[a-z-]+:)*(?:min-h|h|size)-[\d.]+$/,
  shadow: /^(?:[a-z-]+:)*shadow(?:-[\w[\]_(),.-]+)?$/,
  maxW: /^(?:[a-z-]+:)*max-w-[\w.[\]-]+$/,
  tnum: /^(?:tnum|tabular-nums)$/,
  rawColour: /^(?:[a-z-]+:)*(?:bg|text|border|stroke|fill)-(?:white|black|(?:neutral|gray|slate|zinc|red|green|blue|yellow|purple)-\d+)(?:\/\d+)?$/,
};

const GLYPHS = { "·": "middot", "→": "arrow", "←": "arrowLeft", "⚙": "gear", "✕": "cross", "×": "times", "↺": "undo", "🔍": "magnifier", "›": "chevron", "•": "bullet", "—": "emdash", "–": "endash", "☐": "box" };

for (const f of files) {
  const lines = readFileSync(f, "utf8").split("\n");
  lines.forEach((text, i) => {
    const n = i + 1;
    const isComment = /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(text);
    // classes: every token inside quotes/backticks that looks like a utility
    for (const tok of text.split(/[\s"'`{}$]+/)) {
      for (const [g, re] of Object.entries(CLASS_GROUPS)) if (re.test(tok)) bump(g, tok.replace(/^(?:[a-z-]+:)+/, ""), f, n);
    }
    if (!isComment) {
      const code = text.replace(/\/\/.*$/, "").replace(/\{\/\*.*?\*\/\}/g, "");
      for (const [ch, name] of Object.entries(GLYPHS)) {
        const c = code.split(ch).length - 1;
        for (let k = 0; k < c; k++) bump("glyph", name, f, n);
      }
      if (/#[0-9a-fA-F]{3,8}\b/.test(code) && !f.endsWith(".css")) bump("hex", "tsx", f, n);
      if (/toLocaleString\(/.test(code)) bump("format", "toLocaleString", f, n);
      if (/formatAed|\baed\(/.test(code)) bump("format", "formatAed", f, n);
      if (!/(^|\/)(components\/(LetterView|CardView|TermStatementSheet)\.tsx|app\/print\/)/.test(f)) {
        if (/(?<!\$)\{\s*[\w.?!]*\.(?:gradeName|grade_name|grade)\s*\}/.test(code)) bump("raw", "grade", f, n);
        if (/===\s*["'](?:new|re_registration)["']\s*\?\s*["'`]/.test(code)) bump("raw", "type ternary", f, n);
        if (/\bAY \$\{|>\s*AY \{|["'`]AY ["'`]/.test(code)) bump("raw", "AY inline", f, n);
        if (/["'`>]\s*(?:—|none|Not assigned|Not uploaded yet|Not given)\s*["'`<]/.test(code)) bump("raw", "empty text", f, n);
      }
      if (/formatDate\(/.test(code)) bump("format", "formatDate", f, n);
      if (/formatDateTime\(/.test(code)) bump("format", "formatDateTime", f, n);
      if (/type="date"/.test(code)) bump("native", "date", f, n);
      if (/<table\b/.test(code)) bump("native", "table", f, n);
      if (/<select\b/.test(code)) bump("native", "select", f, n);
      if (/type="checkbox"/.test(code)) bump("native", "checkbox", f, n);
      if (/type="radio"/.test(code)) bump("native", "radio", f, n);
      if (/<textarea\b/.test(code)) bump("native", "textarea", f, n);
      if (/type="file"/.test(code)) bump("native", "file", f, n);
      if (/window\.confirm/.test(code)) bump("native", "confirm", f, n);
      if (/<details\b/.test(code)) bump("native", "details", f, n);
      if (/buttonVariants\(/.test(code)) bump("button", "buttonVariants", f, n);
      if (/<Button\b/.test(code)) bump("button", "Button", f, n);
      if (/<button\b/.test(code)) bump("button", "raw<button>", f, n);
      if (/<Card\b/.test(code)) bump("surface", "Card", f, n);
      if (/<LockSection\b/.test(code)) bump("surface", "LockSection", f, n);
      if (/rounded-xl border bg-card/.test(code)) bump("surface", "inline card classes", f, n);
      if (/border-dashed/.test(code)) bump("surface", "dashed", f, n);
      if (/const sel = /.test(code)) bump("dup", "const sel", f, n);
      if (/rounded-full bg-muted/.test(code)) bump("dup", "pill rounded-full bg-muted", f, n);
      if (/rounded-md bg-muted/.test(code)) bump("dup", "pill rounded-md bg-muted", f, n);
      if (/chip\(/.test(code)) bump("dup", "chip()", f, n);
      if (/tag\(/.test(code)) bump("dup", "tag()", f, n);
      if (!/(^|\/)components\/ui\//.test(f)) {
        if (/status-(?:office|parent|ok|enrolled|closed|done)\b/.test(code)) bump("status", "old token", f, n);
        if (/\bbg-status-(?:neutral|info|warning|success|danger|office|parent|ok|enrolled|closed|done)-soft\b/.test(code))
          bump("status", "tinted box", f, n);
      }
      if (/<StatusBadge\b/.test(code)) bump("dup", "StatusBadge", f, n);
      if (/text-2xl font-semibold sm:text-\[1\.625rem\]/.test(code)) bump("dup", "h1 class string", f, n);
      if (/text-xs text-muted-foreground/.test(code)) bump("helper", "text-xs muted", f, n);
      if (/text-sm text-muted-foreground/.test(code)) bump("helper", "text-sm muted", f, n);
      if (/\btitle=/.test(code)) bump("native", "title attr", f, n);
      if (/Open\s*$|>\s*Open\s*</.test(code)) bump("row", "Open", f, n);
    }
  });
}
if (!process.argv.includes("--summary")) {
  console.log(JSON.stringify({ files: files.length, count, sites }, null, 1));
  process.exit(0);
}
const sum = (g, pick = () => true) =>
  Object.entries(count[g] ?? {}).reduce((a, [k, v]) => a + (pick(k) ? v : 0), 0);
const fileCount = (g, key) => new Set(sites[g]?.[key]?.map((s) => s.split(":")[0])).size;
const half = (k) => /\d\.5$/.test(k);
const rows = [
  ["Arbitrary font sizes (text-[..])", sum("fontSize", (k) => k.startsWith("text-["))],
  ["Font-size classes, distinct", Object.keys(count.fontSize ?? {}).length],
  ["Hand-typed H1 class strings", sum("dup", (k) => k === "h1 class string")],
  ["Padding utilities, distinct", Object.keys(count.padding ?? {}).length],
  ["Half-step spacings (padding, gap, margin)", sum("padding", half) + sum("gap", half) + sum("margin", half)],
  ["Shadow classes", sum("shadow")],
  ["Radius classes, distinct", Object.keys(count.radius ?? {}).length],
  ["Rounded-xl or larger", sum("radius", (k) => /-(xl|2xl|3xl)$/.test(k))],
  ["Inline card classes + <Card>", sum("surface", (k) => k === "inline card classes" || k === "Card")],
  ["Hand-written pills", sum("dup", (k) => k.startsWith("pill "))],
  ["Badge implementations (StatusBadge, chip(), tag())", ["StatusBadge", "chip()", "tag()"].filter((k) => count.dup?.[k]).length],
  ["Old status tokens outside components/ui (0)", sum("status", (k) => k === "old token")],
  ["Hand-written tinted boxes outside components/ui (0)", sum("status", (k) => k === "tinted box")],
  ["Raw <table> (table component: 0)", sum("native", (k) => k === "table")],
  ["Middle dots typed", `${sum("glyph", (k) => k === "middot")} in ${fileCount("glyph", "middot")} files`],
  ["Gear · arrows (→ ←) · typed dashes (— –)", [sum("glyph", (k) => k === "gear"), sum("glyph", (k) => /^arrow/.test(k)), sum("glyph", (k) => /dash$/.test(k))].join(" · ")],
  ["Other glyph kinds (× ✕ ↺ 🔍 › • ☐)", ["times", "cross", "undo", "magnifier", "chevron", "bullet", "box"].filter((k) => count.glyph?.[k]).length],
  ["window.confirm · <details>", `${sum("native", (k) => k === "confirm")} · ${sum("native", (k) => k === "details")}`],
  ["Native date fields", sum("native", (k) => k === "date")],
  ["toLocaleString( bypasses", sum("format", (k) => k === "toLocaleString")],
  ["formatAed render lines", sum("format", (k) => k === "formatAed")],
  ["Raw grade sites · inline type ternaries · inline AY (paper mirrors apart)", ["grade", "type ternary", "AY inline"].map((k) => count.raw?.[k] ?? 0).join(" · ")],
  ["Typed empty words (—, none, Not assigned …), a proxy", count.raw?.["empty text"] ?? 0],
  ["Raw <button> with hand-written classes", sum("button", (k) => k === "raw<button>")],
  ["Helper strings (text-xs/sm muted), a proxy", sum("helper")],
  ["Raw colour classes (white, black, palette)", sum("rawColour")],
];
const w = Math.max(...rows.map((r) => r[0].length));
console.log(`${files.length} files in app/ and components/`);
for (const [k, v] of rows) console.log(`${k.padEnd(w)}  ${v}`);
console.log("Not scanned here: money without a currency (audit 71; the lint refuses a bare formatAed since stage 2).");