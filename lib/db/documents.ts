import { and, asc, desc, eq } from "drizzle-orm";
import type { CardFacts } from "@/lib/documents/cards";
import type { LetterFacts } from "@/lib/documents/letter";
import { computeFeePlan } from "@/lib/fees";
import { db, type Db, type Tx } from "./client";
import { loadPlan } from "./fee-plan";
import {
  academicYear,
  area,
  division,
  document,
  enrolment,
  grade,
  guardian,
  institution,
  program,
  student,
} from "./schema";

/** Everything the letter prints for one enrolment, read from the student world approval created. */
export async function letterFacts(exec: Db | Tx, enrolmentId: string): Promise<LetterFacts> {
  const [r] = await exec
    .select({ e: enrolment, s: student, i: institution, programName: program.name, gradeName: grade.name })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(program, eq(program.id, enrolment.programId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .where(eq(enrolment.id, enrolmentId));
  if (!r) throw new Error("letterFacts: no such enrolment");
  const { e, s, i } = r;
  const [[year], [zone], guardians] = await Promise.all([
    exec.select({ label: academicYear.label }).from(academicYear).where(eq(academicYear.id, e.academicYearId)),
    s.areaId ? exec.select({ name: area.name }).from(area).where(eq(area.id, s.areaId)) : Promise.resolve([]),
    exec.select().from(guardian).where(eq(guardian.studentId, s.id)),
  ]);
  const p = await loadPlan(
    exec,
    {
      feePlanId: e.feePlanId,
      institutionId: e.institutionId,
      academicYearId: e.academicYearId,
      gradeId: e.gradeId,
      admissionType: e.admissionType ?? "new",
      transportOptIn: e.transportOptIn,
      areaId: s.areaId ?? "",
    },
    { structure: false }, // approved: the frozen plan alone (ADR-006)
  );
  if (!p.input || !p.plan?.frozenAt) throw new Error("letterFacts: the enrolment's plan is not frozen");
  return {
    yearLabel: year.label,
    institution: { name: i.name, address: i.address, logoPath: i.logoPath, letterheadPath: i.letterheadPath },
    admissionDate: e.admissionDate,
    programName: r.programName,
    admissionNo: s.admissionNo,
    gradeName: r.gradeName,
    admissionType: e.admissionType,
    student: s,
    guardians,
    transport: { optIn: e.transportOptIn, areaName: zone?.name ?? null, pickupPoint: e.pickupPoint },
    fees: computeFeePlan(p.input),
  };
}

/** Everything the ID and OT cards print, or null while the enrolment has no division (cards come with allocation). */
export async function cardFacts(exec: Db | Tx, enrolmentId: string): Promise<CardFacts | null> {
  const [r] = await exec
    .select({
      studentId: student.id,
      admissionNo: student.admissionNo,
      studentName: student.fullName,
      photoPath: student.photoPath,
      institutionName: institution.name,
      yearLabel: academicYear.label,
      gradeName: grade.name,
      divisionName: division.name,
      areaName: area.name,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(division, eq(division.id, enrolment.divisionId))
    .leftJoin(area, eq(area.id, student.areaId))
    .where(eq(enrolment.id, enrolmentId));
  if (!r) return null;
  const { studentId, ...facts } = r;
  const guardians = await exec
    .select({ relation: guardian.relation, fullName: guardian.fullName })
    .from(guardian)
    .where(eq(guardian.studentId, studentId));
  return { ...facts, guardians };
}

/** The newest version of one kind of an enrolment's documents, or none. */
export async function latestDocument(
  exec: Db | Tx,
  enrolmentId: string,
  kind: (typeof document.kind.enumValues)[number],
) {
  const [d] = await exec
    .select()
    .from(document)
    .where(and(eq(document.enrolmentId, enrolmentId), eq(document.kind, kind)))
    .orderBy(desc(document.version))
    .limit(1);
  return d ?? null;
}

/** The Letter tab (screen 7): every version of the form's letter, newest first, and the institution's letterhead. */
export async function lettersOf(applicationId: string) {
  return db()
    .select({
      id: document.id,
      version: document.version,
      generatedAt: document.generatedAt,
      reason: document.reason,
      snapshot: document.snapshot,
    })
    .from(document)
    .innerJoin(enrolment, eq(enrolment.id, document.enrolmentId))
    .where(and(eq(enrolment.applicationId, applicationId), eq(document.kind, "admission_letter")))
    .orderBy(desc(document.version), asc(document.id));
}

/** A document with the institution that scopes it (for `document.read`), or null. */
export async function documentWithScope(id: string) {
  const [d] = await db()
    .select({ doc: document, institutionId: enrolment.institutionId })
    .from(document)
    .innerJoin(enrolment, eq(enrolment.id, document.enrolmentId))
    .where(eq(document.id, id));
  return d ?? null;
}
