import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// The words of the Accounts screens are the owner's (docs/design/accounts-sheets/README.md §5): no old one is left in
// anything a screen, a file or a refusal can say. The list is read from the README's own table.
const ROOT = join(__dirname, "../..");
const ACCOUNTS = [
  "app/(staff)/accounts",
  "app/print",
  "app/api/books",
  "components/books",
  "lib/books",
  "lib/workflows/books",
  "lib/db/books",
  "lib/db/bell.ts",
  "components/Bell.tsx",
  "lib/portals",
  "lib/validators/books.ts",
  "lib/actions/books.ts",
];
/** Where Add's words stand: "Date" is still the head of a list's column, as the approved pictures draw it. */
const ADD = ["app/(staff)/accounts/add", "components/books/EntryForm.tsx", "lib/books/forms.ts"];
/** A menu's old name is wrong wherever it stands. */
const EVERYWHERE = ["app", "components", "lib"];
/** Said by other portals too, and old there as well. */
const ANYWHERE = new Set(["Nothing waits for you", "Taken back over", "switched off, never deleted"]);

/** What the table writes with an example in it, by what of it the code would hold. */
const EXAMPLES: Record<string, string> = {
  "Main bank account is not matched for Dec 2026": "is not matched for",
  "Days close in order. Close 11 Jan 2027 first.": "Days close in order",
  "(Collector) sees it in Payments until it is settled.": "in Payments until it is settled",
  "Held by (name)": "Held by",
  "Salary advances to pay out": "advance to pay out",
  "Nobody owes the school now. The school owes nobody now. Nothing waits for you.": "Nothing waits for you",
  "HR has finalized the salaries of Dec 2026": "HR has finalized the salaries",
  "The month can be closed from …, once all …": "The month can be closed from",
  "A payout that matches no payment, a chargeback, money the provider holds back …": "matches no payment",
  "A petty-cash box is a small box of cash for daily buying …": "is a small box of cash",
};
/** Descriptions of a text, not a text. */
const NOT_A_TEXT = /^(and the (line|note) under|Only some of them)/;
/** Words that live on inside others: only a text that is the word alone is the old one. */
const ALONE = new Set(["Date", "Has", "Owes", "Into", "Book", "Profit", "Pay out", "Bank match", "Paid by"]);

/** What opening rows saved before the rename are still called (lib/books/opening.ts). */
const KEPT = /^(Card|Nomod) money on its way$|^Cheque on its way$/;

const plain = (s: string) => s.replace(/’/g, "'").replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/\s+/g, " ").trim(); // prettier-ignore

function table() {
  const readme = readFileSync(join(ROOT, "docs/design/accounts-sheets/README.md"), "utf8");
  const rows = readme.slice(readme.indexOf("## 5. The words")).split("\n");
  let group = "";
  const words: { group: string; word: string }[] = [];
  for (const row of rows.filter((r) => r.startsWith("| ") && !r.startsWith("| Now |"))) {
    const now = row.split("|")[1]!.trim();
    if (now.startsWith("**")) {
      group = now.replaceAll("*", "");
      continue;
    }
    for (const part of EXAMPLES[now] ? [EXAMPLES[now]!] : now.split("; ")) {
      const word = EXAMPLES[part] ?? part;
      if (!NOT_A_TEXT.test(word)) words.push({ group, word: plain(word) });
    }
  }
  return words;
}

const files = (path: string): string[] =>
  statSync(join(ROOT, path)).isFile()
    ? [path]
    : readdirSync(join(ROOT, path)).flatMap((name) =>
        name === "__tests__" ? [] : files(relative(ROOT, join(ROOT, path, name))),
      );

/** Every string literal and JSX text of a file, with its line. */
function texts(file: string): [number, string][] {
  const source = ts.createSourceFile(file, readFileSync(join(ROOT, file), "utf8"), ts.ScriptTarget.Latest, true);
  const out: [number, string][] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isJsxText(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      // prettier-ignore
      out.push([source.getLineAndCharacterOfPosition(node.getStart()).line + 1, plain(node.text)]);
    node.forEachChild(visit);
  };
  visit(source);
  return out;
}

const code = (paths: string[]) => [...new Set(paths.flatMap(files))].filter((f) => /\.tsx?$/.test(f));

describe("the words of Accounts", () => {
  const words = table();

  it("reads the whole table", () => {
    expect(words.length).toBeGreaterThan(90);
    expect(words).toContainEqual({ group: "Menu", word: "Money on its way" });
  });

  it("has no old word left on a screen, in a file or in a refusal", () => {
    const menu = words.filter((w) => w.group === "Menu" || [...ANYWHERE].some((a) => w.word.includes(a)));
    const look = (paths: string[], list: typeof words) =>
      code(paths).flatMap((file) =>
        texts(file).flatMap(([line, text]) =>
          (KEPT.test(text) ? [] : list)
            .filter(({ word }) => (ALONE.has(word) ? text === word : text.toLowerCase().includes(word.toLowerCase())))
            .filter(({ word }) => word !== "Date" || ADD.some((a) => file.startsWith(a)))
            .map(({ word }) => `${file}:${line} ${word}`),
        ),
      );
    expect([...new Set([...look(ACCOUNTS, words), ...look(EVERYWHERE, menu)])]).toEqual([]);
  });
});
