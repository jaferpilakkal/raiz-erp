// UI audit: static counts over app/ and components/ (type sizes, radii, glyph separators, formatter bypasses).
// Run from the repo root: node docs/ui-audit/tools/scan.mjs > scan.json
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = execSync("git ls-files app components", { encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.(tsx|ts|css)$/.test(f) && !/\.test\./.test(f));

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
      if (/formatDate\(/.test(code)) bump("format", "formatDate", f, n);
      if (/formatDateTime\(/.test(code)) bump("format", "formatDateTime", f, n);
      if (/type="date"/.test(code)) bump("native", "date", f, n);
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
      if (/<StatusBadge\b/.test(code)) bump("dup", "StatusBadge", f, n);
      if (/text-2xl font-semibold sm:text-\[1\.625rem\]/.test(code)) bump("dup", "h1 class string", f, n);
      if (/text-xs text-muted-foreground/.test(code)) bump("helper", "text-xs muted", f, n);
      if (/text-sm text-muted-foreground/.test(code)) bump("helper", "text-sm muted", f, n);
      if (/\btitle=/.test(code)) bump("native", "title attr", f, n);
      if (/Open\s*$|>\s*Open\s*</.test(code)) bump("row", "Open", f, n);
    }
  });
}
console.log(JSON.stringify({ files: files.length, count, sites }, null, 1));
