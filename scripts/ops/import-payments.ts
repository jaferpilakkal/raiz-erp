// The go-live carry-over of the payments taken in the client's sheet (plan M16 decisions 1-5, requirements P2.11).
// Run by the owner, from their own terminal, on a file filled from ops/import-payments-template.csv. Without --apply
// it only reads and prints the report, to be checked against the sheet; with --apply <rows> it writes, all or nothing.
// Env: DATABASE_URL, SUPABASE_URL (no key needed; the target project's; set in the shell, never in a file).
// Flags: --file <csv> --year <the year's name, like 2027-2028> --by <a super admin's email> [--confirm <project ref>] [--apply <the number of rows in the file>]
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { today } from "@/lib/db/applications";
import { formatAed } from "@/lib/format";
import { parseImportCsv } from "@/lib/workflows/collection/import-csv";
import { importPayments, type ImportReport } from "@/lib/workflows/collection/import";
import { checkTarget } from "./create-staff";

const terms = (t: readonly number[]) => t.map((n) => formatAed(n)).join(" · ");

/** The report: no parent contact detail, only the student's admission number and name. */
export function printReport(r: ImportReport, log: (s: string) => void = console.log): void {
  for (const s of r.students) {
    log(`${s.admissionNo}  ${s.name}`);
    log(`    terms ${terms(s.totals)}  |  paid before ${terms(s.paidBefore)}  |  imported ${terms(s.imported)}`);
    log(`    still due (below 0: overpaid) ${terms(s.left)}`);
  }
  for (const i of r.institutions) {
    log(
      `${i.name}: ${i.rows} rows, ${formatAed(i.sum)} in all, highest imported receipt number ${i.highestReceiptNo}.`,
    );
    log("  Set this institution's first receipt number on screen 10 to continue after it.");
  }
}

/** The whole run. Exported so the tests can drive it. */
export async function main(argv: string[], log: (s: string) => void = console.log): Promise<void> {
  process.env.SUPABASE_PUBLISHABLE_KEY ??= "not-used-by-this-script"; // lib/env requires it
  process.env.SUPABASE_SECRET_KEY ??= "not-used-by-this-script"; // nor this: the owner never needs the key for it
  const { values } = parseArgs({
    args: argv,
    strict: true,
    options: {
      file: { type: "string" },
      year: { type: "string" },
      by: { type: "string" },
      confirm: { type: "string" },
      apply: { type: "string" },
    },
  });
  if (!values.file) throw new Error("Missing --file <the filled template>.");
  if (!values.year) throw new Error("Missing --year <the name of the year these payments are for, like 2027-2028>.");
  if (!values.by) throw new Error("Missing --by <the email of the super admin who runs this>.");
  checkTarget(process.env.SUPABASE_URL ?? "", process.env.DATABASE_URL ?? "", values.confirm);

  const rows = parseImportCsv(readFileSync(values.file, "utf8"));
  if (!rows.length) throw new Error("The file has no rows below its header.");
  if (values.apply !== undefined && (!/^\d+$/.test(values.apply) || Number(values.apply) !== rows.length))
    throw new Error(
      `--apply ${values.apply}, but the file has ${rows.length} rows: nothing was written. Run without --apply and check the report.`,
    );

  const [actor] = await db().execute<{ id: string }>(sql`
    select p.user_id as id from user_profile p join auth.users u on u.id = p.user_id
    where lower(u.email) = lower(${values.by}) and p.role = 'super_admin' and p.is_active`);
  if (!actor) throw new Error(`${values.by} is not an active super admin.`);

  const r = await importPayments(rows, actor.id, {
    year: values.year,
    apply: values.apply !== undefined,
    today: today(),
  });
  if (!r.ok) {
    for (const x of r.refusals) log(`Line ${x.line}: ${x.message}`);
    throw new Error(`${r.refusals.length} refusals: nothing was written. Fix the file and run again.`);
  }
  log(`${rows.length} rows for ${values.year}.`);
  printReport(r.report, log);
  log(
    r.applied
      ? `Applied ${rows.length} imported payments.`
      : `Nothing changed. Check the report against the sheet, then run again with --apply ${rows.length}.`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2))
    .then(() => process.exit(0))
    .catch((e: unknown) => {
      console.error("import-payments failed:", e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
