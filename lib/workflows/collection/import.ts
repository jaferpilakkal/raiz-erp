// The go-live carry-over (plan M16 decisions 3-5): payments taken in the client's sheet, each kept under its original
// receipt number, with no receipt of ours. Only scripts/ops/import-payments.ts calls this (a guard test keeps it out
// of app/ and lib/actions): it checks no role, the owner running it is the check. One transaction, all or nothing.
import { and, eq, inArray, isNotNull, not, sql } from "drizzle-orm";
import { academicYear, books, enrolment, feePlan, institution, payment, student, termEntry } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { allocate } from "@/lib/fees/terms";
import { formatDate } from "@/lib/format";
import type { ImportRow } from "./import-csv";
import { termPosition } from "./collect";

export const IMPORT_FROM = "2026-04-01";
const MODES = ["pos", "cash", "nomod", "account_transfer", "other"] as const;
type Mode = (typeof MODES)[number];
type Terms = [number, number, number];

export type Refusal = { line: number; message: string };
export type StudentReport = {
  admissionNo: string;
  name: string;
  totals: Terms;
  paidBefore: Terms;
  imported: Terms;
  /** Total − paid before − imported per term: still due, or below 0 when overpaid. */
  left: Terms;
};
export type InstitutionReport = { name: string; rows: number; sum: number; highestReceiptNo: string };
export type ImportReport = { students: StudentReport[]; institutions: InstitutionReport[] };
export type ImportResult = { ok: true; applied: boolean; report: ImportReport } | { ok: false; refusals: Refusal[] };

const realDate = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.toISOString().slice(0, 10) === s;
};
const add = (a: Terms, b: Terms): Terms => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const byNumber = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
// a receipt number's counter is its last run of digits: "RLC-T1-2027-0100" is after "RLC-T2-2027-0090" (P2.11 {T})
const counterOf = (no: string) => Number(/(\d+)\D*$/.exec(no)?.[1] ?? -1);
const byCounter = (a: string, b: string) => counterOf(a) - counterOf(b) || byNumber(a, b);

/**
 * Checks every row of the file, collecting every refusal before anything is written (decision 4), and with `apply`
 * and no refusal writes it all. Without `apply` it only reads. `by` is the super admin recorded as the actor and as
 * `created_by`; `year` is the name of the year the payments belong to, and each student's own institution's year of that
 * name takes them. `today` (UAE date) bounds Received on. Rows of one student are applied in Received-on order.
 */
export async function importPayments(
  rows: ImportRow[],
  by: string,
  opts: { year: string; apply: boolean; today: string; now?: Date },
): Promise<ImportResult> {
  return withActor(by, "import", async (tx) => {
    // books being started now are waited for, and the next start sees what is written here
    await tx.execute(sql`lock table ${payment} in row exclusive mode`);
    const refusals: Refusal[] = [];
    const refuse = (line: number, message: string) => refusals.push({ line, message });

    // 1. the row's own text
    const good: (ImportRow & { amountN: number; mode: Mode })[] = [];
    for (const r of rows) {
      const before = refusals.length;
      if (!r.admissionNo) refuse(r.line, "No admission number.");
      if (!r.receiptNo) refuse(r.line, "No receipt number.");
      else if (r.receiptNo.length > 40 || /\s/.test(r.receiptNo))
        refuse(r.line, "The receipt number is over 40 characters or holds a space or line break.");
      if (r.reference.length > 100) refuse(r.line, "The reference is over 100 characters."); // as F3's form
      if (r.note.length > 300) refuse(r.line, "The note is over 300 characters.");
      if (!realDate(r.receivedOn)) refuse(r.line, `"${r.receivedOn}" is not a date like 2027-04-15.`);
      else if (r.receivedOn > opts.today) refuse(r.line, `Received on ${r.receivedOn} is after today.`);
      else if (r.receivedOn < IMPORT_FROM) refuse(r.line, `Received on ${r.receivedOn} is before 1 April 2026.`);
      const amountN = /^\d{1,7}$/.test(r.amount) ? Number(r.amount) : 0;
      if (amountN < 1) refuse(r.line, `"${r.amount}" is not a whole number of dirhams above 0.`);
      if (!(MODES as readonly string[]).includes(r.mode))
        refuse(r.line, `"${r.mode}" is not a mode (${MODES.join(", ")}).`);
      else if (r.mode === "other" && !r.note) refuse(r.line, "Mode other needs a note saying what it is.");
      if (refusals.length === before) good.push({ ...r, amountN, mode: r.mode as Mode });
    }

    // 2. the student's enrolment in the year
    const nos = [...new Set(rows.map((r) => r.admissionNo))];
    const found = nos.length
      ? await tx
          .select({
            admissionNo: student.admissionNo,
            name: student.fullName,
            id: enrolment.id,
            institutionId: enrolment.institutionId,
            institutionName: institution.name,
            academicYearId: enrolment.academicYearId,
            gradeId: enrolment.gradeId,
            feePlanId: enrolment.feePlanId,
            frozenAt: feePlan.frozenAt,
            goLive: books.goLive,
          })
          .from(student)
          .leftJoin(
            enrolment,
            and(
              eq(enrolment.studentId, student.id),
              // the year belongs to the enrolment's own institution (enrolment_year_fk)
              inArray(
                enrolment.academicYearId,
                tx.select({ id: academicYear.id }).from(academicYear).where(eq(academicYear.label, opts.year)),
              ),
            ),
          )
          .leftJoin(feePlan, eq(feePlan.id, enrolment.feePlanId))
          .leftJoin(institution, eq(institution.id, enrolment.institutionId))
          .leftJoin(books, eq(books.institutionId, enrolment.institutionId))
          .where(inArray(student.admissionNo, nos))
      : [];
    // hold the enrolments and their plans, as a collection does, so a payment or a fee save cannot slip in between
    const ids = found.flatMap((f) => (f.id ? [f.id] : []));
    if (ids.length) {
      await tx
        .select({ id: enrolment.id })
        .from(enrolment)
        .where(inArray(enrolment.id, ids))
        .orderBy(enrolment.id)
        .for("update");
      await tx
        .select({ id: feePlan.id })
        .from(feePlan)
        .where(
          inArray(
            feePlan.id,
            found.flatMap((f) => (f.feePlanId ? [f.feePlanId] : [])),
          ),
        )
        .orderBy(feePlan.id)
        .for("update");
    }
    const byNo = new Map(found.map((f) => [f.admissionNo, f]));

    // 3. receipt numbers: once in the file and none yet in the system, each institution's on their own (ADR-027)
    const keyOf = (institutionId: string | null | undefined, no: string) => `${institutionId} ${no.toLowerCase()}`;
    const key = (r: ImportRow) => keyOf(byNo.get(r.admissionNo)?.institutionId, r.receiptNo);
    const seen = new Map<string, number>();
    const dup = new Set<number>(); // lines refused here stay out of the balance check, so its refusal names a real row
    for (const r of rows) {
      if (!r.receiptNo) continue;
      const first = seen.get(key(r)); // "r-55" beside "R-55" is the same sheet receipt
      if (first !== undefined) {
        refuse(r.line, `Receipt ${r.receiptNo} is already on line ${first}.`);
        dup.add(r.line);
      } else seen.set(key(r), r.line);
    }
    const taken = new Set(
      (
        await tx
          .select({ institutionId: payment.institutionId, no: payment.receiptNo })
          .from(payment)
          .where(
            and(
              inArray(sql`lower(${payment.receiptNo})`, ["", ...rows.map((r) => r.receiptNo.toLowerCase())]),
              // a cancelled imported payment's number may take the corrected row (M16 Q8 A)
              not(and(eq(payment.imported, true), isNotNull(payment.cancelledAt))!),
            ),
          )
      ).map((p) => keyOf(p.institutionId, p.no)),
    );
    for (const r of rows)
      if (taken.has(key(r))) {
        refuse(r.line, `Receipt ${r.receiptNo} is already in the system.`);
        dup.add(r.line);
      }

    // 4. the plan is frozen, and the books had not started. A child who moved may have a year of this name at each institution: the file does not say
    // which one was paid
    const twice = new Set(found.filter((f) => byNo.get(f.admissionNo) !== f).map((f) => f.admissionNo));
    const perStudent = new Map<string, typeof good>();
    for (const r of good) {
      if (dup.has(r.line)) continue;
      const s = byNo.get(r.admissionNo);
      if (!s) refuse(r.line, `No student has admission number ${r.admissionNo}.`);
      else if (!s.id) refuse(r.line, `${r.admissionNo} has no ${opts.year} enrolment.`);
      else if (twice.has(r.admissionNo))
        refuse(
          r.line,
          `${r.admissionNo} has a ${opts.year} enrolment at each institution: the row does not say which.`,
        );
      else if (!s.frozenAt) refuse(r.line, `${r.admissionNo}'s fee plan is not frozen yet, so it has no fees to pay.`);
      // the books take in no imported payment, so its money would be in neither them nor their opening balances (DR-15)
      else if (s.goLive && r.receivedOn >= s.goLive)
        refuse(
          r.line,
          `Received on ${r.receivedOn}, and Accounts started at ${s.institutionName} on ${formatDate(s.goLive)}: collect it in Fee collection.`,
        );
      else perStudent.set(r.admissionNo, [...(perStudent.get(r.admissionNo) ?? []), r]);
    }

    // 5. the amounts against the terms, oldest date first, one student at a time (the same split as a collection)
    const students: StudentReport[] = [];
    const writes: {
      row: (typeof good)[number];
      enrolmentId: string;
      institutionId: string;
      yearId: string;
      split: Terms;
    }[] = [];
    const sums = new Map<string, InstitutionReport & { institutionId: string; checked: boolean }>();
    for (const [no, list] of perStudent) {
      const s = byNo.get(no)!;
      const e = {
        id: s.id!,
        institutionId: s.institutionId!,
        academicYearId: s.academicYearId!,
        gradeId: s.gradeId!,
        feePlanId: s.feePlanId!,
      };
      const pos = await termPosition(tx, e);
      let owed = pos.owed;
      let balance = pos.balance;
      let imported: Terms = [0, 0, 0];
      for (const r of [...list].sort((a, b) => a.receivedOn.localeCompare(b.receivedOn) || a.line - b.line)) {
        if (r.amountN > balance) {
          refuse(r.line, `${no} owes ${balance} AED, the row pays ${r.amountN}.`);
          continue;
        }
        const split = allocate(r.amountN, owed);
        owed = owed.map((o, i) => o - split[i]!) as Terms;
        balance -= r.amountN;
        imported = add(imported, split);
        writes.push({ row: r, enrolmentId: e.id, institutionId: e.institutionId, yearId: e.academicYearId, split });
        const inst = sums.get(s.institutionName!) ?? {
          name: s.institutionName!,
          rows: 0,
          sum: 0,
          highestReceiptNo: "",
          institutionId: e.institutionId,
          checked: false,
        };
        inst.rows++;
        inst.sum += r.amountN;
        if (!inst.highestReceiptNo || byCounter(r.receiptNo, inst.highestReceiptNo) > 0)
          inst.highestReceiptNo = r.receiptNo;
        sums.set(s.institutionName!, inst);
      }
      students.push({
        admissionNo: no,
        name: s.name,
        totals: pos.totals,
        paidBefore: pos.paid,
        imported,
        left: pos.totals.map((t, i) => t - pos.paid[i]! - imported[i]!) as Terms,
      });
    }
    if (refusals.length) return { ok: false as const, refusals: refusals.sort((a, b) => a.line - b.line) };
    // a follow-up file (Q8's corrected row) must not lower the number screen 10 continues after
    for (const w of writes) {
      const inst = [...sums.values()].find((i) => i.institutionId === w.institutionId);
      if (!inst || inst.checked) continue;
      inst.checked = true;
      const before = await tx
        .select({ n: payment.receiptNo })
        .from(payment)
        .where(and(eq(payment.institutionId, w.institutionId), eq(payment.imported, true)));
      for (const { n } of before) if (byCounter(n, inst.highestReceiptNo) > 0) inst.highestReceiptNo = n;
    }
    const report: ImportReport = {
      students: students.sort((a, b) => byNumber(a.admissionNo, b.admissionNo)),
      institutions: [...sums.values()]
        .map(({ name, rows, sum, highestReceiptNo }) => ({ name, rows, sum, highestReceiptNo }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
    if (!opts.apply) return { ok: true as const, applied: false, report };

    // 6. the writes: a payment as collectPayment makes it, but imported, with the file's number, no VAT, no document
    for (const w of writes.sort(
      (a, b) => a.row.receivedOn.localeCompare(b.row.receivedOn) || a.row.line - b.row.line,
    )) {
      const [p] = await tx
        .insert(payment)
        .values({
          enrolmentId: w.enrolmentId,
          institutionId: w.institutionId,
          academicYearId: w.yearId,
          amount: w.row.amountN,
          receivedOn: w.row.receivedOn,
          mode: w.row.mode,
          reference: w.row.reference || null,
          note: w.row.note || null,
          receiptNo: w.row.receiptNo,
          imported: true,
          createdBy: by,
          ...(opts.now ? { createdAt: opts.now } : {}),
        })
        .returning({ id: payment.id });
      await tx.insert(termEntry).values(
        w.split.flatMap((amount, i) =>
          amount > 0
            ? [
                {
                  enrolmentId: w.enrolmentId,
                  term: i + 1,
                  amount,
                  kind: "payment" as const,
                  paymentId: p!.id,
                  createdBy: by,
                },
              ]
            : [],
        ),
      );
    }
    return { ok: true as const, applied: true, report };
  });
}
