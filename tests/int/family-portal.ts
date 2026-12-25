// A parent's side for the tests of stage 4's PR 4: families admitted through the real approval, their logins, and the
// rows a child's page shows. Everything made is taken away again.
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  circular,
  circularAudience,
  circularRead,
  division,
  divisionTimetable,
  enrolment,
  familyCircularRead,
  familyLogin,
  familyRequest,
  feePlan,
  feePlanLine,
  grade,
  leaveRequest,
  reportCard,
  studentAbsence,
  studentRemark,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { approveApplication } from "@/lib/workflows/approve";
import { allocateDivision } from "@/lib/workflows/divisions";
import { changeStatus } from "@/lib/workflows/students";
import { SUPER } from "./books";
import { familyOf } from "./family";
import { frozenPlan } from "@/tests/factories";
import { dropDivisions, fixtures, gradeId, OFFICER, OLD_YEAR, RZG, yearOf } from "./forms";
import { insertPayment } from "./money";
import { dropLogins, teacherAt } from "./staff";

export type Child = { studentId: string; enrolmentId: string; familyId: string; at: string };

export function portal(tag: string) {
  const f = fixtures(tag);
  const children: Child[] = [];
  const divisions: string[] = [];
  const teachers: { person: string; userId: string }[] = [];
  const users: string[] = [];
  const oldYears: { enrolmentId: string; feePlanId: string }[] = [];
  let receipts = 0;

  /** A form confirmed and approved; the same `email` is one family. */
  async function admit(email: string, over: Record<string, unknown> = {}) {
    const id = await f.submit({ email, fatherMobile: "+971 50 000 0101", ...over });
    await f.confirm(id);
    const r = await approveApplication(OFFICER, id);
    if (!r.ok) throw new Error(r.error.message);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
    const child = {
      studentId: e!.studentId,
      enrolmentId: e!.id,
      familyId: await familyOf(e!.studentId),
      at: e!.institutionId,
    };
    children.push(child);
    return child;
  }
  const atGlobal = async (email: string, over: Record<string, unknown> = {}) =>
    admit(email, { institutionId: RZG, gradeId: await gradeId("KG-1"), dob: "2022-05-01", ...over });

  /** A division of this child's grade with a class teacher of this name, and the child in it. */
  async function allocate(child: Child, teacherName?: string) {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, child.enrolmentId));
    const teacher = teacherName ? await teacherAt(teacherName, child.at) : null;
    if (teacher) teachers.push(teacher);
    const [g] = await db().select().from(grade).where(eq(grade.id, e!.gradeId));
    const [made] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(division)
        .values({
          institutionId: child.at,
          academicYearId: yearOf(child.at),
          programId: g!.programId,
          gradeId: e!.gradeId,
          name: `${tag.slice(-6)}${divisions.length}`,
          capacity: 30,
          classTeacherId: teacher?.person,
          classTeacherSince: teacher && "2027-04-01",
        })
        .returning({ id: division.id }),
    );
    divisions.push(made!.id);
    const r = await allocateDivision(OFFICER, { divisionId: made!.id, enrolment: [child.enrolmentId] });
    if (!r.ok) throw new Error(r.error.message);
    return { divisionId: made!.id, teacher };
  }

  /** Withdraws the child's year from this day. */
  async function withdraw(child: Child, effectiveDate: string) {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, child.enrolmentId));
    const r = await changeStatus(OFFICER, {
      id: e!.id,
      version: e!.version,
      status: "withdrawn",
      effectiveDate,
      reason: "Fictional move",
    });
    if (!r.ok) throw new Error(r.error.message);
  }

  async function pay(child: Child, amount: number, term = 1) {
    if (amount <= 0) return;
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, child.enrolmentId));
    await insertPayment(
      {
        enrolmentId: e!.id,
        institutionId: e!.institutionId,
        academicYearId: e!.academicYearId,
        amount,
        receivedOn: "2026-12-01",
        mode: "pos",
        reference: "POS-1",
        receiptNo: `${tag}-${++receipts}`,
        beforeVatFils: 0,
        vatFils: amount * 100,
        createdBy: OFFICER,
      },
      term,
    );
  }

  /** A year before this one at Raiz Learning Centre, completed, with this much tuition still owed for it. */
  async function yearBefore(child: Child, owes = 0) {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, child.enrolmentId));
    const facts = { institutionId: child.at, academicYearId: OLD_YEAR, gradeId: e!.gradeId, admissionType: "new" as const }; // prettier-ignore
    return withActor(SUPER, "test", async (tx) => {
      const [fp] = await tx
        .insert(feePlan)
        .values({ ...facts, ...frozenPlan() })
        .returning({ id: feePlan.id });
      if (owes)
        await tx.insert(feePlanLine).values({ feePlanId: fp!.id, kind: "tuition", label: "Tuition fee", chargeBasis: "termly", amount: owes, standardAmount: owes, sortOrder: 0, monthMask: 0b111 | (0b1111 << 5) | (0b111 << 9) }); // prettier-ignore
      const [made] = await tx
        .insert(enrolment)
        .values({
          ...facts,
          studentId: child.studentId,
          programId: e!.programId,
          feePlanId: fp!.id,
          status: "completed",
          statusEffectiveDate: "2026-12-01",
        }) // prettier-ignore
        .returning({ id: enrolment.id });
      oldYears.push({ enrolmentId: made!.id, feePlanId: fp!.id });
      return made!.id;
    });
  }

  /** A login whose Supabase user is a bare row: the test says who is signed in. */
  async function signIn(familyId: string) {
    const [u] = await db().execute<{ id: string }>(
      sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${`${tag}-${users.length}@parents.example.test`}, 'authenticated', 'authenticated') returning id`,
    );
    users.push(u!.id);
    await db()
      .insert(familyLogin)
      .values({ familyId, userId: u!.id })
      .onConflictDoUpdate({ target: familyLogin.familyId, set: { userId: u!.id, closedAt: null } });
    return u!.id;
  }

  async function cleanup() {
    const enrolments = [...children.map((c) => c.enrolmentId), ...oldYears.map((o) => o.enrolmentId)];
    const families = [...new Set(children.map((c) => c.familyId))];
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`); // none of these is ever deleted
      if (enrolments.length) {
        await tx.delete(studentRemark).where(inArray(studentRemark.enrolmentId, enrolments));
        await tx.delete(reportCard).where(inArray(reportCard.enrolmentId, enrolments));
        await tx.delete(studentAbsence).where(inArray(studentAbsence.enrolmentId, enrolments));
        await tx.delete(leaveRequest).where(inArray(leaveRequest.enrolmentId, enrolments));
        await tx.delete(familyRequest).where(inArray(familyRequest.familyId, families));
        const ids = sql.join(
          enrolments.map((id) => sql`${id}`),
          sql`, `,
        );
        for (const table of ["term_entry", "refund", "payment"])
          await tx.execute(sql`delete from ${sql.identifier(table)} where enrolment_id in (${ids})`);
      }
      if (divisions.length) {
        await tx.delete(divisionTimetable).where(inArray(divisionTimetable.divisionId, divisions));
        await tx.update(enrolment).set({ divisionId: null }).where(inArray(enrolment.divisionId, divisions));
      }
      const posted = tx
        .select({ id: circular.id })
        .from(circular)
        .where(sql`${circular.title} like ${`${tag}%`}`);
      await tx.delete(circularRead).where(inArray(circularRead.circularId, posted));
      await tx.delete(familyCircularRead).where(inArray(familyCircularRead.circularId, posted)); // no cascade here: the role above skips it
      await tx.delete(circularAudience).where(inArray(circularAudience.circularId, posted));
      await tx.delete(circular).where(sql`${circular.title} like ${`${tag}%`}`);
    });
    await dropDivisions(divisions);
    await dropLogins([...users, ...teachers.map((t) => t.userId)]);
    if (oldYears.length) {
      await db()
        .delete(enrolment)
        .where(inArray(enrolment.id, oldYears.map((o) => o.enrolmentId))); // prettier-ignore
      await db()
        .delete(feePlan)
        .where(inArray(feePlan.id, oldYears.map((o) => o.feePlanId))); // prettier-ignore
    }
    await f.cleanup();
    // teachers last: a division named them
    for (const t of teachers)
      await db()
        .execute(sql`delete from staff_employment where staff_id = ${t.person}`)
        .then(() => db().execute(sql`delete from staff_member where id = ${t.person}`));
  }

  return { f, admit, atGlobal, allocate, withdraw, pay, yearBefore, signIn, cleanup };
}
