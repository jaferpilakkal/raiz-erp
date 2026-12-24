import { and, asc, desc, eq, isNull, lte, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { CardFacts, CardSnapshot } from "@/lib/documents/cards";
import type { CertificateFacts } from "@/lib/documents/certificate";
import type { LetterFacts } from "@/lib/documents/letter";
import type { CreditNoteFacts, RefundLetterFacts } from "@/lib/documents/refund";
import type { ReceiptFacts } from "@/lib/documents/receipt";
import { vatSplit } from "@/lib/fees/terms";
import { computeFeePlan } from "@/lib/fees";
import { yearWords } from "@/lib/format";
import { printedDivision } from "./class-shown";
import { db, type Db, type Tx } from "./client";
import { feeYearColumns, loadPlan } from "./fee-plan";
import {
  academicYear,
  area,
  division,
  document,
  enrolment,
  family,
  grade,
  guardian,
  institution,
  payment,
  program,
  refund,
  student,
  termEntry,
} from "./schema";

/** Everything the letter prints for one enrolment, read from the student world approval created. */
export async function letterFacts(exec: Db | Tx, enrolmentId: string): Promise<LetterFacts> {
  const [r] = await exec
    .select({ e: enrolment, s: student, f: family, i: institution, programName: program.name, gradeName: grade.name })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(family, eq(family.id, student.familyId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(program, eq(program.id, enrolment.programId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .where(eq(enrolment.id, enrolmentId));
  if (!r) throw new Error("letterFacts: no such enrolment");
  const { e, s, f, i } = r;
  const [[year], [zone], guardians] = await Promise.all([
    exec.select({ label: academicYear.label }).from(academicYear).where(eq(academicYear.id, e.academicYearId)),
    e.areaId ? exec.select({ name: area.name }).from(area).where(eq(area.id, e.areaId)) : Promise.resolve([]),
    exec.select().from(guardian).where(eq(guardian.familyId, s.familyId)),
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
      areaId: e.areaId ?? "",
    },
    { structure: false }, // approved: the frozen plan alone (ADR-006)
  );
  if (!p.input || !p.plan?.frozenAt) throw new Error("letterFacts: the enrolment's plan is not frozen");
  return {
    yearLabel: year.label,
    institution: {
      name: i.name,
      address: i.address,
      phone: i.phone,
      logoPath: i.logoPath,
      letterheadPath: i.letterheadPath,
    },
    admissionDate: e.admissionDate,
    programName: r.programName,
    admissionNo: s.admissionNo,
    gradeName: r.gradeName,
    admissionType: e.admissionType,
    student: { ...s, email: f.loginEmail, villaDetails: f.villaDetails },
    guardians,
    transport: { optIn: e.transportOptIn, areaId: e.areaId, areaName: zone?.name ?? null, pickupPoint: e.pickupPoint },
    fees: computeFeePlan(p.input),
  };
}

/** Everything the receipt of one payment prints (plan M12 decision 9), read inside the payment's transaction. */
export async function receiptFacts(exec: Db | Tx, paymentId: string): Promise<ReceiptFacts> {
  const father = alias(guardian, "father");
  const [r] = await exec
    .select({
      p: payment,
      i: institution,
      s: student,
      e: enrolment,
      gradeName: grade.name,
      divisionName: printedDivision(),
      yearLabel: academicYear.label,
      year: feeYearColumns,
      fatherName: father.fullName,
    })
    .from(payment)
    .innerJoin(enrolment, eq(enrolment.id, payment.enrolmentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .leftJoin(father, and(eq(father.familyId, student.familyId), eq(father.relation, "father")))
    .where(eq(payment.id, paymentId));
  if (!r || r.p.beforeVatFils === null || r.p.vatFils === null)
    throw new Error("receiptFacts: no such receipt payment");
  const { p, e, i, s } = r;
  const plan = await loadPlan(
    exec,
    {
      feePlanId: e.feePlanId,
      institutionId: e.institutionId,
      academicYearId: e.academicYearId,
      gradeId: e.gradeId,
      admissionType: "new",
      transportOptIn: false,
      areaId: "",
    },
    { structure: false },
  );
  if (!plan.input || !plan.plan?.frozenAt) throw new Error("receiptFacts: the enrolment's plan is not frozen");
  // every kind of entry (M14 decision 7): the sum of a term is what is paid in it, whatever moved the money
  const far = alias(termEntry, "far_entry");
  const raw = await exec
    .select({
      kind: termEntry.kind,
      receiptNo: payment.receiptNo,
      receivedOn: payment.receivedOn,
      mode: payment.mode,
      reference: payment.reference,
      refundedOn: refund.refundedOn,
      createdAt: termEntry.createdAt,
      term: termEntry.term,
      otherTerm: far.term,
      amount: termEntry.amount,
    })
    .from(termEntry)
    .leftJoin(payment, eq(payment.id, termEntry.paymentId))
    .leftJoin(refund, eq(refund.id, termEntry.refundId))
    .leftJoin(far, and(eq(far.carryId, termEntry.carryId), ne(far.id, termEntry.id)))
    .where(eq(termEntry.enrolmentId, e.id))
    .orderBy(asc(termEntry.createdAt), asc(termEntry.term), asc(termEntry.kind));
  const entries: ReceiptFacts["entries"] = raw.map((x) => ({
    kind: x.kind,
    otherTerm: x.otherTerm,
    receiptNo: x.receiptNo ?? "",
    receivedOn:
      x.kind === "payment"
        ? x.receivedOn!
        : (x.refundedOn ?? x.createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" })),
    mode: x.mode ?? "other",
    reference: x.reference,
    term: x.term,
    amount: x.amount,
  }));
  return {
    institution: i,
    student: {
      ...s,
      fatherName: r.fatherName,
      gradeName: r.gradeName,
      divisionName: r.divisionName,
      yearLabel: r.yearLabel,
      year: r.year,
    },
    payment: {
      ...p,
      beforeVatFils: p.beforeVatFils!,
      vatFils: p.vatFils!,
      issuedOn: p.createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" }), // the day the database's check uses
    },
    fees: computeFeePlan(plan.input),
    entries,
  };
}

/** Everything a refund's letter and credit note print (plan M14 decision 6), read inside the refund's transaction. */
export async function refundFacts(
  exec: Db | Tx,
  refundId: string,
  issuedOn: string,
): Promise<{ letter: RefundLetterFacts; creditNote: CreditNoteFacts }> {
  const father = alias(guardian, "father");
  const [r] = await exec
    .select({
      f: refund,
      i: institution,
      s: student,
      e: enrolment,
      gradeName: grade.name,
      divisionName: printedDivision(),
      yearLabel: academicYear.label,
      fatherName: father.fullName,
    })
    .from(refund)
    .innerJoin(enrolment, eq(enrolment.id, refund.enrolmentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .leftJoin(father, and(eq(father.familyId, student.familyId), eq(father.relation, "father")))
    .where(eq(refund.id, refundId));
  if (!r) throw new Error("refundFacts: no such refund");
  const { f, i, s } = r;
  const inst = { name: i.name, address: i.address, phone: i.phone, trn: i.trn, logoPath: i.logoPath };
  const stu = {
    fullName: s.fullName,
    admissionNo: s.admissionNo,
    fatherName: r.fatherName,
    gradeName: r.gradeName,
    divisionName: r.divisionName,
    yearLabel: r.yearLabel,
  };
  return {
    letter: {
      institution: inst,
      student: stu,
      refund: {
        amount: f.amount,
        term: f.term,
        refundedOn: f.refundedOn,
        mode: f.mode,
        reference: f.reference,
        reason: f.reason,
        creditNoteNo: f.creditNoteNo,
        beforeVatFils: f.beforeVatFils,
        vatFils: f.vatFils,
      },
    },
    creditNote: {
      institution: inst,
      student: stu,
      creditNote: {
        no: f.creditNoteNo,
        issuedOn, // a tax document: the day of issue, as the other credit notes of the series
        beforeVatFils: f.beforeVatFils,
        vatFils: f.vatFils,
      },
      source: { kind: "refund", term: f.term },
    },
  };
}

/**
 * What the credit note of a cancelled receipt prints (plan M14 decisions 4 and 6), read inside the cancel's
 * transaction after the cancellation columns are set. The VAT reversed is the receipt's own stored split.
 */
export async function cancelFacts(exec: Db | Tx, paymentId: string, issuedOn: string): Promise<CreditNoteFacts> {
  const father = alias(guardian, "father");
  const [r] = await exec
    .select({
      p: payment,
      i: institution,
      s: student,
      gradeName: grade.name,
      divisionName: printedDivision(),
      yearLabel: academicYear.label,
      fatherName: father.fullName,
    })
    .from(payment)
    .innerJoin(enrolment, eq(enrolment.id, payment.enrolmentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .leftJoin(father, and(eq(father.familyId, student.familyId), eq(father.relation, "father")))
    .where(eq(payment.id, paymentId));
  if (!r?.p.creditNoteNo) throw new Error("cancelFacts: no such cancelled payment");
  const { p, i, s } = r;
  const split =
    p.beforeVatFils !== null && p.vatFils !== null
      ? { beforeVatFils: p.beforeVatFils, vatFils: p.vatFils }
      : vatSplit(p.amount);
  return {
    institution: { name: i.name, address: i.address, phone: i.phone, trn: i.trn, logoPath: i.logoPath },
    student: {
      fullName: s.fullName,
      admissionNo: s.admissionNo,
      fatherName: r.fatherName,
      gradeName: r.gradeName,
      divisionName: r.divisionName,
      yearLabel: r.yearLabel,
    },
    creditNote: { no: p.creditNoteNo!, issuedOn, ...split },
    // the date the cancelled receipt prints: its day of issue (requirements P2.5), not the day the money came in
    source: {
      kind: "cancellation",
      receiptNo: p.receiptNo,
      receiptDate: p.createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" }),
    },
  };
}

/** Everything the ID and OT cards print, or null while the enrolment has no division (cards come with allocation). */
export async function cardFacts(exec: Db | Tx, enrolmentId: string): Promise<CardFacts | null> {
  const [r] = await exec
    .select({
      familyId: student.familyId,
      admissionNo: student.admissionNo,
      studentName: student.fullName,
      photoPath: student.photoPath,
      institutionName: institution.name,
      institutionPhone: institution.phone,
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
    .leftJoin(area, eq(area.id, enrolment.areaId))
    .where(eq(enrolment.id, enrolmentId));
  if (!r) return null;
  const { familyId, ...facts } = r;
  const guardians = await exec
    .select({ relation: guardian.relation, fullName: guardian.fullName, mobile: guardian.mobile })
    .from(guardian)
    .where(eq(guardian.familyId, familyId));
  return { ...facts, guardians };
}

/**
 * The row's place ended with the child leaving, and its certificate stands (Y10). One they came back to in the same year
 * is open again, and moving up from it later leaves no reason on it.
 */
export const certified = sql<boolean>`(${enrolment}.status in ('withdrawn', 'completed') and ${enrolment}.status_reason is not null
  and exists (select 1 from document c where c.enrolment_id = ${enrolment}.id and c.kind = 'leaving_certificate'))`;

/**
 * What the leaving certificate of a place that has ended prints (Y10). `joinedOn`: the first day the child could come in
 * the stay this place ends, at this institution; a stay that ended with a leaving before is another one's.
 */
export async function certificateFacts(exec: Db | Tx, enrolmentId: string): Promise<CertificateFacts> {
  const [r] = await exec
    .select({
      e: enrolment,
      s: student,
      institution: { name: institution.name, logoPath: institution.logoPath },
      gradeName: grade.name,
      divisionName: division.name,
      year: { startDate: academicYear.startDate, endDate: academicYear.endDate },
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .where(eq(enrolment.id, enrolmentId));
  if (!r?.e.statusEffectiveDate || !r.e.statusReason) throw new Error("certificateFacts: the child has not left");
  const places = await exec
    .select({
      admittedOn: enrolment.admissionDate,
      startDate: academicYear.startDate,
      endedOn: enrolment.statusEffectiveDate,
      status: enrolment.status,
      certified,
    })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(
      and(
        eq(enrolment.studentId, r.s.id),
        eq(enrolment.institutionId, r.e.institutionId),
        lte(academicYear.startDate, r.year.startDate),
      ),
    )
    .orderBy(desc(academicYear.startDate));
  let first = places[0]!;
  for (const p of places.slice(1)) {
    if (p.status === "withdrawn" && p.endedOn! < p.startDate) continue; // given up before it began: never theirs
    if (p.status === "withdrawn" || p.certified) break;
    first = p;
  }
  const parents = await exec
    .select({ relation: guardian.relation, name: guardian.fullName })
    .from(guardian)
    .where(eq(guardian.familyId, r.s.familyId));
  const named = (relation: "father" | "mother") => parents.find((p) => p.relation === relation)?.name;
  return {
    institution: r.institution,
    studentName: r.s.fullName,
    admissionNo: r.s.admissionNo,
    dob: r.s.dob,
    nationality: r.s.nationalityState,
    parent: named("father") ?? named("mother") ?? null,
    // admitted in winter for April: the year's first day; during the year: that day
    joinedOn: first.admittedOn && first.admittedOn > first.startDate ? first.admittedOn : first.startDate,
    gradeName: r.gradeName,
    divisionName: r.divisionName,
    years: yearWords(r.year),
    leftOn: r.e.statusEffectiveDate,
    reason: r.e.statusReason,
  };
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
      enrolmentId: document.enrolmentId,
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

/**
 * A division's cards of one kind, one to a page: the current version for every Enrolled student, in roll order (alphabetical,
 * as screen 8's roll). Null for an unknown division; the caller checks `document.read` against `institutionId`.
 */
export async function divisionCards(divisionId: string, kind: "id_card" | "ot_card") {
  const [d] = await db()
    .select({ institutionId: division.institutionId, name: division.name })
    .from(division)
    .where(and(eq(division.id, divisionId), isNull(division.removedAt)));
  if (!d) return null;
  const cards = await db()
    .select({ snapshot: document.snapshot, templateVersion: document.templateVersion })
    .from(document)
    .innerJoin(enrolment, eq(enrolment.id, document.enrolmentId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(
      and(
        eq(enrolment.divisionId, divisionId),
        eq(enrolment.status, "enrolled"),
        eq(document.kind, kind),
        sql`${document.version} = (select max(d.version) from document d where d.enrolment_id = ${document.enrolmentId} and d.kind = ${document.kind})`,
      ),
    )
    .orderBy(asc(student.fullName), asc(student.admissionNo));
  return { ...d, cards: cards.map((c) => ({ ...c, snapshot: c.snapshot as CardSnapshot })) };
}
