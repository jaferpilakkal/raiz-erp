import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  bookAccount,
  books,
  enrolment,
  feePlan,
  feePlanLine,
  institution,
  institutionProgram,
  student,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { gradeId, JUNIOR, YEAR } from "./forms";

/** Demo Super Admin (seed). */
export const SUPER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

export type TestBooks = { id: string; account: Record<string, string> };

/** A throwaway institution that runs Raiz Junior Scholar, its accounts by key; its books started on `goLive`, or not. */
export async function testBooks(name: string, goLive: string | null): Promise<TestBooks> {
  const tag = `${name}${Date.now() % 1e6}`;
  return withActor(SUPER, "test", async (tx) => {
    const [{ id }] = await tx
      .insert(institution)
      .values({
        name: `Example ${tag}`,
        shortCode: tag,
        receiptNoFormat: `${tag}-{YYYY}-{N}`,
        creditNoteFormat: `${tag}-CN-{YYYY}-{N}`,
        trn: "100000000000003",
      })
      .returning({ id: institution.id });
    await tx.insert(institutionProgram).values({ institutionId: id, programId: JUNIOR });
    if (goLive) await tx.insert(books).values({ institutionId: id, goLive, startedBy: SUPER });
    const rows = await tx.select().from(bookAccount).where(eq(bookAccount.institutionId, id));
    return { id, account: Object.fromEntries(rows.filter((r) => r.key).map((r) => [r.key, r.id])) };
  });
}

/** A Grade 7 pupil who owes 9,000 of tuition, 3,000 a term: the enrolment's id. */
export async function pupil(institutionId: string): Promise<string> {
  const tuition = { annualNew: 9000, annualRereg: 9000 };
  const plan = computeFeePlan({
    structure: { tuition, feeTypes: [] },
    admissionType: "re_registration",
    transport: null,
  });
  const at = {
    institutionId,
    academicYearId: YEAR,
    gradeId: await gradeId("GRADE-7"),
    admissionType: "re_registration" as const,
  };
  return withActor(SUPER, "test", async (tx) => {
    const [fp] = await tx
      .insert(feePlan)
      .values({ ...at, frozenAt: new Date() })
      .returning({ id: feePlan.id });
    await tx.insert(feePlanLine).values(
      plan.lines.map((l, i) => ({
        feePlanId: fp.id,
        kind: "tuition" as const,
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.amount,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
    const no = `BOOKS-${crypto.randomUUID().slice(0, 13).toUpperCase()}`;
    const [s] = await tx
      .insert(student)
      .values({ admissionNo: no, fullName: `Example ${no}`, dob: "2015-01-01", gender: "girl", status: "active" })
      .returning({ id: student.id });
    const [e] = await tx
      .insert(enrolment)
      .values({
        ...at,
        studentId: s.id,
        programId: JUNIOR,
        admissionDate: "2027-04-01",
        feePlanId: fp.id,
        status: "approved",
      })
      .returning({ id: enrolment.id });
    return e.id;
  });
}

/** Brings the pupil's tuition down, so that what they paid is overpaid. */
export const lowerTuition = (enrolmentId: string, amount: number) =>
  withActor(SUPER, "test", (tx) =>
    tx.execute(sql`update fee_plan_line set amount = ${amount}, is_overridden = true where kind = 'tuition'
      and fee_plan_id = (select fee_plan_id from enrolment where id = ${enrolmentId})`),
  );

/** Deletes the institutions' books, pupils and payments; money rows are insert-only by trigger, so with the triggers off. */
export async function cleanBooks(ids: string[]) {
  const of = inArray(sql`institution_id`, ids);
  const pupils = sql`(select id from enrolment where ${of})`;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    for (const t of [
      "book_line",
      "book_entry",
      "book_item",
      "book_party",
      "day_close",
      "month_close",
      "books",
      "book_account",
    ])
      // prettier-ignore
      await tx.execute(sql`delete from ${sql.identifier(t)} where ${of}`);
    await tx.execute(sql`delete from document where enrolment_id in ${pupils}`);
    await tx.execute(sql`delete from term_entry where enrolment_id in ${pupils}`);
    await tx.execute(sql`delete from student where id in (select student_id from enrolment where ${of})`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select id from fee_plan where ${of})`);
    for (const t of ["refund", "payment", "number_counter", "enrolment", "fee_plan", "institution_program"])
      await tx.execute(sql`delete from ${sql.identifier(t)} where ${of}`);
    await tx.delete(institution).where(inArray(institution.id, ids));
  });
}
