// How many of the 87 helper strings of 01-helper-text.md that "leave the screen" are still in app/ and components/.
// Run from the repo root: node docs/ui-audit/tools/helper-text.mjs [gitRef] [--list]
//   no ref: the working tree; a ref (origin/main, HEAD, a sha): the files at that ref, read with git.
//   --list: one line per row, present or gone, with its phrase.
// The check is 87 on main (the start), and the stage targets in docs/plans/ui-redesign.md §8 on the way down.
// Text is matched after `{" "}` is dropped, the HTML entities (&apos; &amp; ...) are decoded and runs of whitespace
// collapse to one space, so JSX line wrapping does not matter. A phrase sits inside one text run (no tag in it).
// Rows: the row number of 01-helper-text.md Part A, its distinctive phrase, and the file its text lives in (a part of
// the path) where the same words appear elsewhere. `min` is how many times the phrase must occur (a string shown twice).
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const list = args.includes("--list");
const ref = args.find((a) => !a.startsWith("--"));

const ROWS = [
  [1, 'data-testid="dashboard-institutions"', "dashboard/page"],
  [3, 'note="waiting on parent"', "dashboard/page"],
  [4, 'note="step 3 queue"', "dashboard/page"],
  [5, 'note="cards generated"', "dashboard/page"],
  [6, "Awaiting approval · oldest first", "dashboard/page"],
  [7, 'placeholder="Name, admission no., mobile"', "submissions/page"],
  [8, "enabled only for rows with a confirmed admission number", "submissions/page"],
  [9, "The office fills the same form for a family", "submissions/new"],
  [11, 'hint="(if known)"', "AdmissionForm"],
  [12, "Elder sibling: name · grade · institution", "AdmissionForm"],
  [14, 'placeholder: "Indian, Kerala"', "AdmissionForm"],
  [15, "784-YYYY-NNNNNNN-N", "AdmissionForm"],
  [16, 'placeholder: "NIL if none"', "AdmissionForm"],
  [17, 'hint="(JPEG, PNG or WebP, up to 2 MB)"', "AdmissionForm"],
  [18, "Medical information (if any)", "AdmissionForm"],
  [19, "(defaults to the villa above)", "AdmissionForm"],
  [20, "Transport is optional. If chosen", "AdmissionForm"],
  [23, "the student leaves this list", "allocate/page"],
  [24, "ID card and OT card generated for each student", "divisions/page"],
  [26, 'text-muted-foreground">student</span>', "cards/page"],
  [27, "A4 · 8 per sheet", "cards/page"],
  [28, "Kept current automatically", "cards/page"],
  [29, 'placeholder="Name or admission no."', "students/page"],
  [30, 'text-xs text-muted-foreground">{r.feeHint}', "students/page"],
  [31, 'placeholder="Required for withdrawn"', "students/page"],
  [32, "aren't behind the switch", "students/page"],
  [33, 'title="Enrolment status"', "students/page"],
  [34, 'title="Student status"', "students/page"],
  [35, "is what the sibling check looks for", "students/page"],
  [36, 'label="Photo (JPEG, PNG or WebP, up to 2 MB)"', "students/page"],
  [37, 'label="Photo (JPEG, PNG or WebP, up to 2 MB)"', "applications/[id]/page"],
  [38, "These warn rather than block", "applications/[id]/page"],
  [39, "Re-registration waives the registration fee", "ConfirmFields"],
  [40, "(for life: it stays as approved)", "ConfirmFields"],
  [41, "Re-registration keeps the existing number", "ConfirmFields"],
  [42, 'placeholder="🔍 Search all institutions"', "SiblingCheck"],
  [43, "Applies when the sibling joined Raiz", "SiblingCheck"],
  [44, "Tuition only. Percents add up", "applications/[id]/fees"],
  [45, "Sibling (follows the verdict on Details)", "applications/[id]/fees"],
  [46, "annual, before discounts", "applications/[id]/fees"],
  [49, "Amount (blank: the fee type's own)", "applications/[id]/fees"],
  [51, "Split 30% / 40% / 30%, whole dirhams", "applications/[id]/fees"],
  [53, "Monthly fees = {", "applications/[id]/fees"],
  [54, "⚙ On Approve", "applications/[id]/fees"],
  [55, "fees changes ${first} only", "applications/[id]/fees"],
  [56, "automatically {WHY[cur.reason]}", "letter/page"],
  [57, "from the institution record", "letter/page"],
  [58, "Regenerates itself", "letter/page"],
  [59, "Find a student </label>", "StudentFind"],
  [62, "Each month is a tick box", "FeeLinesForm"],
  [63, "+ Add fee · for this student only", "FeeLinesForm"],
  [64, "One-time: the current term.", "FeeLinesForm"],
  [65, 'label="Reason (payments have started, so it is needed)"', "FeeLinesForm"],
  [68, "Type what the parent pays and how", "collect/page"],
  [69, "Needed for every mode except Cash", "CollectForm"],
  [70, "optional; needed for Other", "CollectForm"],
  [72, "Due now <Money", "CollectForm"],
  [73, "Up to the overpaid", "MoneyBack"],
  [74, "Needed for every mode except Cash", "MoneyBack"],
  [77, "`${sel.admissionNoFormat}, first number ${sel.admissionNoStart}`", "masters/(setup)/page"],
  [78, "Switch on to add the new institution.", "masters/(setup)/page"],
  [79, 'label="Admission number format ({YYYY}', "masters/(setup)/page"],
  [80, "(the counter starts here; numbers already given never change)", "masters/(setup)/page"],
  [81, 'label="Logo (JPEG, PNG or WebP, up to 2 MB)"', "masters/(setup)/page"],
  [82, "Letterhead (printed at the top of the admission letter)", "masters/(setup)/page"],
  [83, "Or create a new program in the", "masters/(setup)/page"],
  [85, "VAT 5%, included in every fee", "masters/(setup)/page"],
  [86, "`${sel.receiptNoFormat}, first number ${sel.receiptNoStart}`", "masters/(setup)/page"],
  [87, "`${sel.creditNoteFormat}, first number ${sel.creditNoteStart}`", "masters/(setup)/page"],
  [88, "{T} is the term of the payment date", "masters/(setup)/page"],
  [89, "{NUMBER_NOTE}</p>", "masters/(setup)/page", 2], // the same paragraph shown a second time, under the form
  [90, "TRN (15 digits)", "masters/(setup)/page"],
  [91, "Receipt number format ({T} for the term)", "masters/(setup)/page"],
  [92, 'placeholder="+ Grade"', "programs-section"],
  [93, 'placeholder="+ Year, e.g. 2028-2029"', "years-section"],
  [94, 'placeholder="+ Staff member"', "staff-members/page"],
  [95, 'placeholder="+ Program"', "programs-section"],
  [96, 'placeholder="+ Area"', "masters/fees/page"],
  [97, "Institutions (a super admin works in all)", "staff/page"],
  [100, "A dash means the fee type doesn't apply to that grade", "masters/fees/page"],
  [101, "Whole dirhams. Leave a box empty for a dash", "masters/fees/page"],
  [102, "All · the only fee discounts touch", "masters/fees/page"],
  [103, "Selected students only (officer adds it to a student's fees)", "masters/fees/page"],
  [104, "It appears as a new column above", "masters/fees/page"],
  [105, 'title="Fee rules"', "masters/fees/page"],
  [107, "How the sibling discount works in your sheet", "masters/fees/page"],
  [108, "Set by hand; the sheet's figure now", "CorrectSection"],
];

const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 64 << 20 });
const norm = (s) =>
  s
    .replaceAll('{" "}', " ")
    .replace(/&(apos|rsquo|#39);/g, "'")
    .replace(/&(ldquo|rdquo|quot);/g, '"')
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ");
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === "node_modules" || e.name === ".next" ? [] : walk(join(dir, e.name))) : [join(dir, e.name)],
  );
const isSource = (f) => /\.tsx?$/.test(f) && !/\.d\.ts$/.test(f);

const files = ref
  ? git("ls-tree", "-r", "--name-only", ref, "app", "components").split("\n").filter(isSource).map((f) => [f, () => git("show", `${ref}:${f}`)])
  : ["app", "components"].flatMap(walk).filter(isSource).map((f) => [f, () => readFileSync(f, "utf8")]);
const texts = files.map(([f, read]) => [f, norm(read())]);

const count = (hay, needle) => hay.split(needle).length - 1;
let present = 0;
const gone = [];
for (const [row, phrase, file = "", min = 1] of ROWS) {
  const n = texts.filter(([f]) => f.includes(file)).reduce((sum, [, t]) => sum + count(t, norm(phrase)), 0);
  const here = n >= min;
  if (here) present++;
  else gone.push(row);
  if (list) console.log(`${String(row).padStart(3)}  ${here ? "present" : "gone   "}  ${phrase}  (${file})`);
}
console.log(`${present} of ${ROWS.length} helper strings still in app/ and components/ (${ref ?? "working tree"}); ${files.length} files read`);
if (!list && gone.length) console.log(`gone: rows ${gone.join(", ")}`);
