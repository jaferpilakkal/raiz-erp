// Next year for the tests of stage 5's PR 5: 2028–2029 at both institutions with its fees, open for answers, and
// children of 2027–2028 whose parents answer. Everything made is taken away again.
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  academicYear,
  application,
  discount,
  division,
  document,
  enrolment,
  family,
  feeChangeNote,
  feePlan,
  feeType,
  feeTypeAmount,
  grade,
  reRegistration,
  student,
  transportRate,
  tuitionRate,
} from "@/lib/db/schema";
import { reRegisterInput } from "@/lib/validators/reregistration";
import { approveApplication } from "@/lib/workflows/approve";
import { reRegister } from "@/lib/workflows/reregistration";
import { changeStatus } from "@/lib/workflows/students";
import { yearAt } from "./books";
import { portal, type Child } from "./family-portal";
import { areaId, code, gradeId, OFFICER, RLC, RZG } from "./forms";

export const DAY = "2027-05-01"; // the year asked from is 2027–2028, the one asked about 2028–2029
export const CLOSES = "2027-06-30";
export const START = "2028-04-01";
/** Given up in autumn: next year has not begun, this year's place stands. */
export const AUTUMN = "2027-10-04";

export function nextYear(tag: string) {
  const p = portal(tag);
  /** Each institution's 2028–2029, and its area Baniyas. */
  const next: Record<string, string> = {};
  const baniyas: Record<string, string> = {};
  const mine: Child[] = [];
  const types: string[] = [];

  const at = (who: string) => `${who}.${tag}@example.com`.toLowerCase();

  /** Tuition 900 for a child who comes back, books 500; the registration fee is for new admissions only. */
  async function setup() {
    for (const i of [RLC, RZG]) {
      next[i] = await yearAt(i, { label: "2028-2029", startDate: START, endDate: "2029-03-31" });
      baniyas[i] = await areaId("Baniyas", i);
      const own = { institutionId: i, academicYearId: next[i]! };
      const grades = await db().select().from(grade).where(eq(grade.institutionId, i));
      await db()
        .insert(tuitionRate)
        .values(
          grades.map((g) => ({ ...own, programId: g.programId, gradeId: g.id, annualNew: 1000, annualRereg: 900 })),
        );
      await db()
        .insert(transportRate)
        .values({ ...own, areaId: baniyas[i]!, monthlyFee: 330 });
      for (const [name, appliesTo, amount, sortOrder] of [
        ["Books", "all_in_grade", 500, 1],
        ["Registration", "new_admissions", 200, 2],
      ] as const) {
        const [t] = await db()
          .insert(feeType)
          .values({ ...own, name, chargeBasis: "one_time", appliesTo, sortOrder, term: 1 })
          .returning({ id: feeType.id });
        types.push(t!.id);
        await db()
          .insert(feeTypeAmount)
          .values(grades.map((g) => ({ feeTypeId: t!.id, gradeId: g.id, amount })));
      }
    }
    await db()
      .update(academicYear)
      .set({ reregOpens: "2027-04-10", reregCloses: CLOSES, reregOpenedAt: new Date() })
      .where(inArray(academicYear.id, Object.values(next)));
  }

  /** A child of this year with a photo, asked about next year; the same `house` is one family. */
  async function child(who: string, { house = who, ...over }: { house?: string } & Record<string, unknown> = {}) {
    const names = { studentName: `${who} ${tag}`, ...over };
    const global = over.institutionId === RZG;
    const c = global ? await p.atGlobal(at(house), names) : await p.admit(at(house), names);
    mine.push(c);
    await db().update(student).set({ photoPath: `students/${c.studentId}/photo.jpg` }).where(eq(student.id, c.studentId)); // prettier-ignore
    return c;
  }
  async function ask(c: Child, goes = RLC) {
    await db()
      .insert(reRegistration)
      .values({
        studentId: c.studentId,
        enrolmentId: c.enrolmentId,
        institutionId: goes,
        academicYearId: next[goes]!,
        askedAt: new Date(),
      })
      .onConflictDoNothing(); // a test marks the row before the answer
  }
  /** The sibling discount of this year, which next year's answer claims again. */
  const discounted = async (c: Child) =>
    db()
      .insert(discount)
      .values({ feePlanId: (await place(c)).feePlanId, kind: "sibling", name: "Sibling", percent: 10, createdBy: OFFICER }); // prettier-ignore

  const rowOf = async (c: Child) =>
    (await db().select().from(reRegistration).where(eq(reRegistration.studentId, c.studentId)))[0]!;
  const place = async (c: Child) => (await db().select().from(enrolment).where(eq(enrolment.id, c.enrolmentId)))[0]!;
  const nextPlace = async (c: Child) =>
    (
      await db()
        .select()
        .from(enrolment)
        .where(and(eq(enrolment.studentId, c.studentId), inArray(enrolment.academicYearId, Object.values(next))))
    )[0];
  const formOf = async (c: Child) =>
    (
      await db()
        .select()
        .from(application)
        .where(eq(application.id, (await rowOf(c)).applicationId!))
    )[0]!;
  const familyRow = async (c: Child) => (await db().select().from(family).where(eq(family.id, c.familyId)))[0]!;

  /** The parent's answer, asked first: the page as the record fills it, with what the parent changes. */
  async function answer(c: Child, house: string, over: Record<string, unknown> = {}, goes = RLC) {
    await ask(c, goes);
    const input = reRegisterInput.parse({
      enrolmentId: c.enrolmentId,
      version: 0,
      email: at(house),
      fatherMobile: "+971 50 000 0101",
      areaId: baniyas[goes],
      villaDetails: "Villa 1",
      transportOptIn: "no",
      ...over,
    });
    const r = await reRegister({ userId: OFFICER }, input, {}, DAY);
    if (!r.ok) throw new Error(r.error.message);
    return (await formOf(c)).id;
  }
  /** Approves an answer on its own page. */
  async function approve(formId: string) {
    const r = await approveApplication(OFFICER, formId);
    if (!r.ok) throw new Error(`${code(r)}: ${r.error.message}`);
  }
  const status = async (enrolmentId: string, to: "withdrawn" | "approved", effectiveDate: string) => {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, enrolmentId));
    const reason = to === "withdrawn" ? "Moving to another city" : null;
    const r = await changeStatus(OFFICER, { id: e!.id, version: e!.version, status: to, effectiveDate, reason });
    if (!r.ok) throw new Error(r.error.message);
  };

  async function cleanup() {
    const ids = mine.map((c) => c.studentId);
    const years = Object.values(next);
    if (ids.length) {
      await db().delete(reRegistration).where(inArray(reRegistration.studentId, ids));
      const later = and(inArray(enrolment.studentId, ids), inArray(enrolment.academicYearId, years));
      // letters, notes and money are never deleted: with the triggers off
      await db().transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`);
        const placed = tx.select({ id: enrolment.id }).from(enrolment).where(later);
        await tx.delete(document).where(inArray(document.enrolmentId, placed));
        await tx.delete(feeChangeNote).where(inArray(feeChangeNote.enrolmentId, placed));
        for (const table of ["term_entry", "payment"])
          await tx.execute(sql`delete from ${sql.identifier(table)} where enrolment_id in (${placed})`);
      });
      const gone = await db().delete(enrolment).where(later).returning({ plan: enrolment.feePlanId });
      await db().update(application).set({ siblingStudentId: null }).where(inArray(application.studentId, ids));
      const forms = await db()
        .delete(application)
        .where(inArray(application.studentId, ids))
        .returning({ plan: application.feePlanId });
      const plans = [...gone, ...forms].flatMap((r) => r.plan ?? []);
      if (plans.length) await db().delete(feePlan).where(inArray(feePlan.id, plans));
    }
    await p.cleanup();
    await db().delete(feeTypeAmount).where(inArray(feeTypeAmount.feeTypeId, types));
    await db().delete(feeType).where(inArray(feeType.id, types));
    await db().delete(transportRate).where(inArray(transportRate.academicYearId, years));
    await db().delete(tuitionRate).where(inArray(tuitionRate.academicYearId, years));
    // a division is never deleted by the app: with the triggers off
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.delete(division).where(inArray(division.academicYearId, years));
    });
    await db().delete(academicYear).where(inArray(academicYear.id, years));
  }

  return { p, next, baniyas, at, setup, cleanup, child, ask, discounted, answer, approve, status, rowOf, place, nextPlace, formOf, familyRow }; // prettier-ignore
}
export { gradeId };
