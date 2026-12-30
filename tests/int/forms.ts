// Shared fixtures for the M5 integration tests: fictional forms, confirmed and cleaned up again.
import { and, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { getFeeView } from "@/lib/db/fee-plan";
import { suggestAdmissionNo } from "@/lib/db/review";
import {
  academicYear,
  application,
  area,
  division,
  document,
  emailSend,
  enrolment,
  family,
  feeChangeNote,
  feePlan,
  grade,
  reRegistration,
  student,
  transportNote,
} from "@/lib/db/schema";
import { applicationInput } from "@/lib/validators/application";
import { submitApplication } from "@/lib/workflows/applications";
import type { DocumentParts } from "@/lib/validators/documents";
import { pgError } from "@/lib/workflows/form";
import { confirmApplication } from "@/lib/workflows/review";
import { frozenPlan } from "@/tests/factories";
import { newFamily } from "./family";

export const RZG = "11111111-1111-4111-8111-111111111111";
export const RLC = "22222222-2222-4222-8222-222222222222";
export const BUDS = "44444444-4444-4444-8444-444444444444";
export const JUNIOR = "55555555-5555-4555-8555-555555555555";
/** Each institution's own 2027–2028 (ADR-048). */
export const YEAR = "33333333-3333-4333-8333-333333333333"; // Raiz Learning Centre's
export const YEAR_RZG = "33333333-3333-4333-8333-333333333334";
export const YEARS = [YEAR, YEAR_RZG];
/** Last year's, with the seed's carried-over pupils: Raiz Learning Centre's, then Raiz Global's. */
export const OLD_YEAR = "33333333-3333-4333-8333-333333333332";
export const OLD_YEARS = [OLD_YEAR, "33333333-3333-4333-8333-333333333331"];
export const yearOf = (institutionId: string) => (institutionId === RZG ? YEAR_RZG : YEAR);
export const OFFICER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"; // Raiz Learning Centre officer
export const OMAR = "RZ-2023-044"; // active, born 2012: an older sibling for anyone born later
export const LEO = "RZ-2022-015"; // withdrawn

/** Each institution has its own grades and areas (ADR-048): the seed's KG is Raiz Global's, Grades 1 to 9 are the other's. */
export const gradeId = async (name: string, institutionId = name.startsWith("KG") ? RZG : RLC) =>
  (
    await db()
      .select()
      .from(grade)
      .where(and(eq(grade.name, name), eq(grade.institutionId, institutionId)))
  )[0].id;
export const areaId = async (name: string, institutionId = RLC) =>
  (
    await db()
      .select()
      .from(area)
      .where(and(eq(area.name, name), eq(area.institutionId, institutionId)))
  )[0].id;
export const row = async (id: string) => (await db().select().from(application).where(eq(application.id, id)))[0];
export const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error!.code);
/** A form's plan as screen 6 shows it. */
export const view = async (id: string) => getFeeView(await row(id));

/**
 * The backend that waits for `lock` (a pg_locks condition), once one does; null if none does within the time. No
 * timer to guess: a workflow that skips the lock never shows up here, however slow the machine.
 */
export async function waiterFor(lock: SQL, ms = 10_000) {
  for (const until = Date.now() + ms; Date.now() < until;) {
    const [r] = await db().execute<{ pid: number }>(
      sql`select pid from pg_locks where not granted and ${lock} limit 1`,
    );
    if (r) return r.pid;
    await new Promise((res) => setTimeout(res, 20));
  }
  return null;
}

/** Test clean-up of divisions: the database refuses a delete (a division is removed, not deleted), so as for money rows. */
export const dropDivisions = (ids: string[]) =>
  ids.length
    ? db().transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`);
        await tx.delete(division).where(inArray(division.id, ids));
      })
    : undefined;

/** The constraint a write breaks, or "" when it succeeds. */
export const broken = async (write: Promise<unknown>) => {
  try {
    await write;
    return "";
  } catch (e) {
    return pgError(e).constraint;
  }
};

/** The test's own lines of the export log, which only grows: they go with the triggers off. */
export const clearExports = (mine: SQL) =>
  db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`delete from export_log where ${mine}`);
  });

/** Tracks what a test file creates, and deletes it again (integration tests restore what they change). */
export function fixtures(tag: string) {
  const forms: string[] = [];
  const students: string[] = [];
  const elders = { families: [] as string[], plans: [] as string[] };

  /** A fictional elder brother or sister with a place in a school year; their admission number. */
  async function elder(yearId = YEAR) {
    const [year] = await db().select().from(academicYear).where(eq(academicYear.id, yearId));
    const at = { institutionId: year!.institutionId, academicYearId: yearId, admissionType: "new" as const };
    const [g] = await db()
      .select()
      .from(grade)
      .where(eq(grade.institutionId, at.institutionId))
      .orderBy(desc(grade.sequence))
      .limit(1);
    const admissionNo = `RZ-1998-${elders.families.length + 1}${Date.now() % 1e6}`;
    const familyId = await newFamily();
    elders.families.push(familyId);
    const [s] = await db()
      .insert(student)
      .values({ familyId, admissionNo, fullName: `${tag} Elder ${admissionNo}`, dob: "2012-01-01", gender: "boy" })
      .returning({ id: student.id });
    students.push(s!.id);
    const [plan] = await db()
      .insert(feePlan)
      .values({ ...at, gradeId: g!.id, ...frozenPlan(year!) })
      .returning({ id: feePlan.id });
    elders.plans.push(plan!.id);
    await db()
      .insert(enrolment)
      .values({
        ...at,
        studentId: s!.id,
        programId: g!.programId,
        gradeId: g!.id,
        admissionDate: year!.startDate,
        feePlanId: plan!.id,
        status: "approved",
      });
    return admissionNo;
  }

  /** A public form; `parts`: the staged files of its documents (ADR-038). */
  async function submit(over: Record<string, unknown> = {}, parts?: DocumentParts) {
    const at = (over.institutionId as string | undefined) ?? RLC;
    const inGrade = (over.gradeId as string | undefined) ?? (await gradeId("GRADE-7", at));
    const [{ programId }] = await db().select({ programId: grade.programId }).from(grade).where(eq(grade.id, inGrade));
    const r = applicationInput.safeParse({
      institutionId: at,
      programId,
      gradeId: inGrade,
      admissionType: "new",
      siblingClaimed: "no",
      siblingClaimText: "Elder brother at Raiz", // kept only when siblingClaimed is "yes"
      studentName: `${tag} Child ${forms.length}`,
      dob: "2015-03-04",
      gender: "girl",
      nationalityState: "Indian, Kerala",
      // its own email, so two forms of a test are not brothers and sisters unless it says so
      email: `${tag.replace(/[^a-z0-9]+/gi, "-")}-${forms.length}@example.com`.toLowerCase(),
      mobile: "+971 50 000 0000",
      fatherName: "Fictional Father",
      motherName: "Fictional Mother",
      areaId: await areaId("Baniyas", at),
      villaDetails: "Villa 1",
      transportOptIn: "no",
      ...over,
    });
    if (!r.success) throw new Error(JSON.stringify(r.error.issues));
    const s = await submitApplication(null, "public_form", r.data, null, parts);
    if (!s.ok) throw new Error(s.error.message);
    forms.push(s.id);
    return s.id;
  }

  /** Officer confirms (screen 5) with the next free number unless one is given. Returns the number. */
  async function confirm(id: string, admissionNo?: string) {
    const a = await row(id);
    const no = admissionNo ?? (await suggestAdmissionNo(YEAR, RLC))!;
    const r = await confirmApplication(
      OFFICER,
      id,
      {
        version: a.version,
        gradeId: a.gradeId,
        admissionType: a.admissionType,
        admissionNo: no,
        admissionDate: "2026-11-16",
      },
      "confirm",
    );
    if (!r.ok) throw new Error(r.error.message);
    return no;
  }

  async function cleanup() {
    if (!forms.length && !students.length) return;
    const plans = forms.length
      ? (await db().select({ p: application.feePlanId }).from(application).where(inArray(application.id, forms)))
          .map((r) => r.p)
          .filter((p): p is string => p !== null)
      : [];
    const enrolments = (
      await db()
        .select({ id: enrolment.id })
        .from(enrolment)
        .where(
          or(
            forms.length ? inArray(enrolment.applicationId, forms) : undefined,
            students.length ? inArray(enrolment.studentId, students) : undefined,
          ),
        )
    ).map((e) => e.id);
    // a mail's row names its form or its year and is never deleted (a trigger refuses it): a test's own go first
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      if (forms.length) await tx.delete(emailSend).where(inArray(emailSend.applicationId, forms));
      if (enrolments.length) await tx.delete(emailSend).where(inArray(emailSend.enrolmentId, enrolments));
    });
    if (enrolments.length)
      // document versions are never deleted (a trigger refuses it); a test's own fictional ones go, with triggers off
      await db().transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`);
        await tx.delete(document).where(inArray(document.enrolmentId, enrolments));
        await tx.delete(feeChangeNote).where(inArray(feeChangeNote.enrolmentId, enrolments)); // F2's notes, insert-only
        await tx.delete(transportNote).where(inArray(transportNote.enrolmentId, enrolments)); // and a leaver's, off the bus
      });
    const pupils = [
      ...(forms.length ? [inArray(student.createdFromApplicationId, forms)] : []),
      ...(students.length ? [inArray(student.id, students)] : []),
    ];
    // next year's place given up alone is an answer (stage 5, Y6)
    const theirs = db()
      .select({ id: student.id })
      .from(student)
      .where(or(...pupils));
    await db().delete(reRegistration).where(inArray(reRegistration.studentId, theirs));
    if (forms.length) await db().delete(enrolment).where(inArray(enrolment.applicationId, forms));
    if (students.length) await db().delete(enrolment).where(inArray(enrolment.studentId, students));
    if (forms.length)
      await db().update(application).set({ siblingStudentId: null }).where(inArray(application.id, forms));
    await db()
      .delete(student)
      .where(or(...pupils));
    if (forms.length) await db().delete(application).where(inArray(application.id, forms));
    if (plans.length) await db().delete(feePlan).where(inArray(feePlan.id, plans));
    if (elders.plans.length) await db().delete(feePlan).where(inArray(feePlan.id, elders.plans));
    if (elders.families.length) await db().delete(family).where(inArray(family.id, elders.families));
  }

  return { forms, students, submit, confirm, elder, cleanup };
}
