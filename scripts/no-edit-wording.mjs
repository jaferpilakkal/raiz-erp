// Product rule: the word "edit" (Edit, editable, edit mode) never appears in UI text, labels, routes or component names.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = ["app", "components", "lib"];
const re = /\bedit(s|ed|ing|able|or)?\b/i;
const skip = (p) => /__tests__|\.test\.|node_modules/.test(p);
let bad = 0;

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (skip(p)) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|css|mdx?)$/.test(name)) {
      if (re.test(p)) {
        console.error(`${p}: forbidden word "edit" in file name`);
        bad++;
      }
      readFileSync(p, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (re.test(line)) {
            console.error(`${p}:${i + 1}: forbidden word "edit"`);
            bad++;
          }
        });
    }
  }
}
for (const r of roots) {
  try {
    walk(r);
  } catch {
    // root may not exist yet
  }
}
if (bad) process.exit(1);
console.log("no-edit-wording: ok");
